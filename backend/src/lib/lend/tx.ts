/**
 * D49: wrap a lender's instructions in one v0 tx the user signs. The relay is fee payer and signs first.
 * Lenders charge account rent to the signer (the user, who holds no SOL), so the tx starts with a relay → user
 * transfer of exactly the rent the lender takes, measured by simulation; the user's SOL ends where it started.
 * On a new loan that rent comes back to Ownback as the "Account setup" fee in USDC, out of the borrowed USDC.
 */
import {
  AddressLookupTableAccount, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { ApiError } from '../../shared/errors.js';
import { USDC } from '../../shared/chains.js';
import { jupiterPriceUsd6 } from '../jupiter-price.js';
import { feeDestination, msgHash, requireRelay, solRpc, tokenProgramOf } from '../jupiter-swap.js';
import { setupFeeUsd6 } from './math.js';

const SOL_USDC = new PublicKey(USDC.solana.value);
const WSOL = 'So11111111111111111111111111111111111111112';
const MAX_TX_BYTES = 1232;
/** Probe top-up: comfortably above any lender's rent (~0.025 SOL measured), below the relay's working balance. */
const PROBE_LAMPORTS = 30_000_000;

export type BuiltLend = { txBase64: string; msgHash: string; feePayer: string; rentLamports: bigint; feeUsd6: bigint };

const lutCache = new Map<string, AddressLookupTableAccount>();
export async function lookupTables(addrs: string[]): Promise<AddressLookupTableAccount[]> {
  const out: AddressLookupTableAccount[] = [];
  for (const a of addrs) {
    let t = lutCache.get(a);
    if (!t) {
      const r = await solRpc().getAddressLookupTable(new PublicKey(a));
      if (!r.value) throw new ApiError('UPSTREAM', { reason: 'lut_missing', lut: a });
      t = r.value;
      lutCache.set(a, t);
    }
    out.push(t);
  }
  return out;
}

/** Compile; the relay pays and the owner is the only other signer, or we refuse to sign. Pure apart from compile; exported for tests. */
export function compileLend(relay: PublicKey, owner: PublicKey, ixs: TransactionInstruction[], luts: AddressLookupTableAccount[], blockhash: string): VersionedTransaction {
  const msg = new TransactionMessage({ payerKey: relay, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(luts);
  const n = msg.header.numRequiredSignatures;
  const signers = msg.staticAccountKeys.slice(0, n).map((k) => k.toBase58());
  if (n !== 2 || signers[0] !== relay.toBase58() || signers[1] !== owner.toBase58()) {
    throw new ApiError('UPSTREAM', { reason: 'unexpected_signers', signers });
  }
  const tx = new VersionedTransaction(msg);
  let size = 0;
  try { size = tx.serialize().length; } catch { size = MAX_TX_BYTES + 1; }
  if (size > MAX_TX_BYTES) throw new ApiError('UPSTREAM', { reason: 'tx_too_large', size });
  return tx;
}

async function simulate(tx: VersionedTransaction, owner: PublicKey) {
  const c = solRpc();
  const pre = await c.getBalance(owner);
  const sim = await c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, accounts: { addresses: [owner.toBase58()], encoding: 'base64' } });
  if (sim.value.err) {
    const logs = (sim.value.logs ?? []).filter((l) => /Error|error|failed|insufficient/i.test(l)).slice(-4);
    throw new ApiError('UPSTREAM', { reason: 'loan_sim_failed', err: JSON.stringify(sim.value.err), logs });
  }
  const post = sim.value.accounts?.[0]?.lamports ?? pre;
  return { userDelta: post - pre };
}

/**
 * Build the user-signed tx for one lender step.
 * `needs.usdc` / `needs.mint`: make sure the user's token accounts exist first (relay pays their rent).
 * `chargeSetup`: a new loan; the lender's rent comes back as a USDC fee (needs `OWNBACK_FEE_ACCOUNT`).
 */
type LendOpts = {
  owner: string; ixs: TransactionInstruction[]; luts: string[];
  needs?: { usdc?: boolean; mint?: string }; chargeSetup?: boolean | { rentLamports: bigint }; maxFeeUsd6?: bigint;
};

export async function buildLendTx(opts: LendOpts): Promise<BuiltLend> {
  const relay = requireRelay();
  const { tx, rentLamports, feeUsd6 } = await prepareLendTx(relay.publicKey, opts);
  tx.sign([relay]);
  return { txBase64: Buffer.from(tx.serialize()).toString('base64'), msgHash: msgHash(tx), feePayer: relay.publicKey.toBase58(), rentLamports, feeUsd6 };
}

/** Everything but the relay's signature (also used by scripts/loan-sim.ts with only the relay's address). */
export async function prepareLendTx(relayPk: PublicKey, opts: LendOpts): Promise<{ tx: VersionedTransaction; rentLamports: bigint; feeUsd6: bigint }> {
  const relay = { publicKey: relayPk };
  const owner = new PublicKey(opts.owner);
  const c = solRpc();
  const luts = await lookupTables(opts.luts);
  const pre: TransactionInstruction[] = [];
  if (opts.needs?.usdc) {
    pre.push(createAssociatedTokenAccountIdempotentInstruction(relay.publicKey, getAssociatedTokenAddressSync(SOL_USDC, owner), owner, SOL_USDC));
  }
  if (opts.needs?.mint) {
    const mint = new PublicKey(opts.needs.mint);
    const program = await tokenProgramOf(opts.needs.mint);
    pre.push(createAssociatedTokenAccountIdempotentInstruction(relay.publicKey, getAssociatedTokenAddressSync(mint, owner, false, program), owner, mint, program));
  }
  const relayBal = await c.getBalance(relay.publicKey);
  const probe = Math.min(PROBE_LAMPORTS, relayBal - 5_000_000);
  if (probe <= 0) throw new ApiError('KEEPER_DISABLED', { reason: 'relay_low' });
  const top = (n: number) => SystemProgram.transfer({ fromPubkey: relay.publicKey, toPubkey: owner, lamports: n });
  const { blockhash } = await c.getLatestBlockhash('confirmed');

  // 1) Measure the rent the lender takes from the user.
  const probed = await simulate(compileLend(relay.publicKey, owner, [top(probe), ...pre, ...opts.ixs], luts, blockhash), owner);
  const rent = Math.max(0, probe - probed.userDelta);

  // 2) Setup fee on a new loan: rent at the SOL price, whole cents up, paid in USDC after the borrow.
  let feeUsd6 = 0n;
  const post: TransactionInstruction[] = [];
  const fee = await feeDestination(); // shortcut: no setup fee until Ownback's USDC account exists (the first USDC-gas buy opens it)
  const setupRent = typeof opts.chargeSetup === 'object' ? opts.chargeSetup.rentLamports : opts.chargeSetup ? BigInt(rent) : 0n;
  if (setupRent > 0n && fee?.exists) {
    const sol = await jupiterPriceUsd6(WSOL);
    feeUsd6 = sol ? setupFeeUsd6(setupRent, sol) : 0n;
    if (opts.maxFeeUsd6 != null && feeUsd6 > opts.maxFeeUsd6) throw new ApiError('PRICE_MOVED', { reason: 'setup_fee_rose', feeUsd6: feeUsd6.toString() });
    if (feeUsd6 > 0n) {
      post.push(createTransferCheckedInstruction(
        getAssociatedTokenAddressSync(SOL_USDC, owner), SOL_USDC, fee.ata, owner, feeUsd6, 6, [], TOKEN_PROGRAM_ID,
      ));
    }
  }

  // 3) Final tx with the exact top-up; it must still simulate and leave the user's SOL unchanged.
  const ixs = [...(rent > 0 ? [top(rent)] : []), ...pre, ...opts.ixs, ...post];
  const tx = compileLend(relay.publicKey, owner, ixs, luts, blockhash);
  const final = await simulate(tx, owner);
  if (final.userDelta < 0) throw new ApiError('UPSTREAM', { reason: 'rent_mismatch', userDelta: final.userDelta });
  return { tx, rentLamports: BigInt(rent), feeUsd6 };
}

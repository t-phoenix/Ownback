/**
 * D50: who pays Solana gas on a buy swap. The buyer picks one of three before signing:
 *  - usdc:    relay is fee payer; the same tx repays Ownback the gas + new account rent in USDC.
 *  - sol:     the buyer's wallet is fee payer and pays gas + rent in SOL; the relay doesn't sign.
 *  - gasless: Jupiter Ultra; Jupiter's gas payer or a market maker pays and takes it from the trade.
 * Every tx is checked (signers, simulation) before the buyer sees it; the server keeps its message hash.
 */
import { PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction,
  getAccountLenForMint, getAssociatedTokenAddressSync, getMint,
} from '@solana/spl-token';
import { ApiError } from '../shared/errors.js';
import { ownbackFeeUsd6 } from './fees.js';
import {
  jupiterPriceUsd6, jupiterSwapInstructions, scrubWhy, ultraMinUsd6, ultraOrder, PRIORITY_MAX_LAMPORTS, SOL_USDC,
  type JupIx, type JupiterQuote,
} from './jupiter-price.js';
import {
  RELAY_MIN_LAMPORTS, assertRelayFunded, ensureAta, feeDestination, type FeeDest, loadRelay, msgHash, requireRelay, solRpc, swapQuote, tokenProgramOf,
} from './jupiter-swap.js';
import { lookupTables } from './lend/tx.js';
import { setupFeeUsd6 } from './lend/math.js';

export const FEE_MODES = ['usdc', 'sol', 'gasless'] as const;
export type FeeMode = (typeof FEE_MODES)[number];

const WSOL = 'So11111111111111111111111111111111111111112';
const SIG_LAMPORTS = 5_000;
/** A wallet that pays fees must stay rent-exempt (0-byte system account). */
export const KEEP_LAMPORTS = 890_880;
const MAX_TX_BYTES = 1232;
const BUDGET = 'ComputeBudget111111111111111111111111111111';

export type Relay = { address: string; balanceLamports: string; minLamports: string; ok: boolean };

let relayHit: { at: number; v: Relay } | null = null;
/** The relay's public address and SOL (cached 15 s). Public: anyone may top it up. */
export async function relayStatus(): Promise<Relay | null> {
  const k = loadRelay();
  if (!k) return null;
  if (relayHit && Date.now() - relayHit.at < 15_000) return relayHit.v;
  const bal = await solRpc().getBalance(k.publicKey);
  const v = { address: k.publicKey.toBase58(), balanceLamports: String(bal), minLamports: String(RELAY_MIN_LAMPORTS), ok: bal >= RELAY_MIN_LAMPORTS };
  relayHit = { at: Date.now(), v };
  return v;
}

export async function solPriceUsd6(): Promise<bigint> {
  const p = await jupiterPriceUsd6(WSOL);
  if (!p) throw new ApiError('UPSTREAM', { reason: 'sol_price' });
  return p;
}

/** Owner's token account for `mint` and the rent it costs if it doesn't exist yet (0 when it does). */
export async function ataRent(owner: string, mint: string): Promise<{ ata: PublicKey; rent: number; program: PublicKey }> {
  const c = solRpc();
  const program = await tokenProgramOf(mint);
  const ata = getAssociatedTokenAddressSync(new PublicKey(mint), new PublicKey(owner), false, program);
  if (await c.getAccountInfo(ata)) return { ata, rent: 0, program };
  const m = await getMint(c, new PublicKey(mint), 'confirmed', program);
  return { ata, rent: await c.getMinimumBalanceForRentExemption(getAccountLenForMint(m)), program };
}

/** Gas a tx can cost: signatures × 5000 + compute-unit limit × price (what Solana charges, used or not). Pure; exported for tests. */
export function gasLamports(budget: { programId: string; data: Buffer }[], signatures: number): number {
  let limit = 200_000n, price = 0n;
  for (const ix of budget) {
    if (ix.programId !== BUDGET || ix.data.length < 1) continue;
    if (ix.data[0] === 2 && ix.data.length >= 5) limit = BigInt(ix.data.readUInt32LE(1));
    if (ix.data[0] === 3 && ix.data.length >= 9) price = ix.data.readBigUInt64LE(1);
  }
  return signatures * SIG_LAMPORTS + Number((limit * price + 999_999n) / 1_000_000n);
}

/** Most gas one composed swap can cost (the priority fee is capped in the request). */
export const maxGas = (signatures: number) => signatures * SIG_LAMPORTS + PRIORITY_MAX_LAMPORTS;

const toIx = (j: JupIx) => new TransactionInstruction({
  programId: new PublicKey(j.programId),
  keys: j.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
  data: Buffer.from(j.data, 'base64'),
});

/** Compile; the signers must be exactly `signers` (fee payer first), or we refuse. */
async function compile(payer: PublicKey, signers: PublicKey[], ixs: TransactionInstruction[], luts: string[]): Promise<VersionedTransaction> {
  const { blockhash } = await solRpc().getLatestBlockhash('confirmed');
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(await lookupTables(luts));
  const n = msg.header.numRequiredSignatures;
  const got = msg.staticAccountKeys.slice(0, n).map((k) => k.toBase58());
  if (got.join() !== signers.map((s) => s.toBase58()).join()) throw new ApiError('UPSTREAM', { reason: 'unexpected_signers', signers: got.length });
  const tx = new VersionedTransaction(msg);
  let size = MAX_TX_BYTES + 1;
  try { size = tx.serialize().length; } catch { /* too large */ }
  if (size > MAX_TX_BYTES) throw new ApiError('UPSTREAM', { reason: 'tx_too_large', size });
  return tx;
}

async function simulateOk(tx: VersionedTransaction): Promise<void> {
  const sim = await solRpc().simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  if (!sim.value.err) return;
  const logs = (sim.value.logs ?? []).filter((l) => /Error|error|failed|insufficient/i.test(l)).slice(-3).map(scrubWhy);
  console.warn('swap_sim_failed', JSON.stringify(sim.value.err), logs.join(' | '));
  throw new ApiError('UPSTREAM', { reason: 'swap_sim_failed', why: scrubWhy(JSON.stringify(sim.value.err)) });
}

export type BuiltFeeSwap = {
  txBase64: string; msgHash: string; feePayer: string; feeMode: FeeMode;
  quote: Pick<JupiterQuote, 'outAmount' | 'routePlan'>;
  /** USDC that goes into the swap (usdc mode: amount less the network fee when the wallet holds no more). */
  swapUsd6: bigint;
  networkFeeUsd6?: bigint; networkFeeLamports?: number; jupiterFeeBps?: number; requestId?: string;
};

type BuyIn = { owner: string; mint: string; amountUsd6: bigint; haveUsd6: bigint; dexes?: string };

/** USDC transfer from the buyer to Ownback's fee account, inside the swap tx. */
const usdcTo = (owner: PublicKey, to: PublicKey, amount: bigint) =>
  createTransferCheckedInstruction(getAssociatedTokenAddressSync(new PublicKey(SOL_USDC), owner), new PublicKey(SOL_USDC), to, owner, amount, 6, [], TOKEN_PROGRAM_ID);

/**
 * Jupiter's instructions for a USDC → mint swap of `swapUsd6`, ready to compose.
 * D44's Ownback fee is our own USDC transfer in the same tx, not Jupiter's platform fee: Jupiter's fee path fails
 * simulation (error 6014, wrong token program) when the output is a Token-2022 mint, which every xStock is.
 */
async function swapIxs(b: BuyIn, swapUsd6: bigint, ata: PublicKey, dest: FeeDest | null, payer?: PublicKey) {
  const own = dest ? ownbackFeeUsd6(swapUsd6) : 0n;
  const { quote } = await swapQuote({ owner: b.owner, inputMint: SOL_USDC, outputMint: b.mint, amountRaw: swapUsd6 - own, ...(b.dexes ? { dexes: b.dexes } : {}) });
  const r = await jupiterSwapInstructions({
    quoteResponse: quote.raw, userPublicKey: b.owner, destinationTokenAccount: ata.toBase58(),
    ...(payer ? { payer: payer.toBase58() } : {}),
  });
  if ('why' in r) {
    const why = scrubWhy(r.why);
    console.warn('swap_build_failed', why);
    throw new ApiError('UPSTREAM', { reason: 'swap_build_failed', why });
  }
  const budget = r.computeBudgetInstructions.map(toIx);
  const body = [...r.setupInstructions, r.swapInstruction, ...(r.cleanupInstruction ? [r.cleanupInstruction] : []), ...(r.otherInstructions ?? [])].map(toIx);
  if (own > 0n) body.push(usdcTo(new PublicKey(b.owner), dest!.ata, own));
  return { quote, budget, body, luts: r.addressLookupTableAddresses };
}

/** usdc: relay pays gas and rent; the buyer repays both in USDC inside the same tx. */
export async function buildSwapUsdc(b: BuyIn): Promise<BuiltFeeSwap> {
  const relay = requireRelay();
  await assertRelayFunded(relay.publicKey);
  const owner = new PublicKey(b.owner);
  const feeTo = await feeDestination();
  const { rent } = await ataRent(b.owner, b.mint);
  const ata = new PublicKey(await ensureAta(b.owner, b.mint)); // relay creates it (proven path for Token-2022)
  // Ownback's own USDC account, opened once by the relay at Ownback's cost (never charged to the buyer).
  const openFee = feeTo && !feeTo.exists && feeTo.wallet
    ? [createAssociatedTokenAccountIdempotentInstruction(relay.publicKey, feeTo.ata, feeTo.wallet, new PublicKey(SOL_USDC), TOKEN_PROGRAM_ID)]
    : [];
  const sol = feeTo ? await solPriceUsd6() : 0n;
  // Most it can cost, so the swap leaves room for the repayment when the wallet holds just the buy amount.
  const cap = feeTo ? setupFeeUsd6(BigInt(maxGas(2) + rent), sol) : 0n;
  const swapUsd6 = b.haveUsd6 >= b.amountUsd6 + cap ? b.amountUsd6 : b.haveUsd6 - cap;
  if (swapUsd6 < 100_000n) throw new ApiError('INSUFFICIENT_FREE', { availableUsd6: b.haveUsd6.toString(), where: 'solana', reason: 'network_fee' });
  const { quote, budget, body, luts } = await swapIxs(b, swapUsd6, ata, feeTo, relay.publicKey);
  const gas = gasLamports(budget.map((i) => ({ programId: i.programId.toBase58(), data: i.data })), 2);
  const fee = feeTo ? setupFeeUsd6(BigInt(gas + rent), sol) : 0n;
  const repay = fee > 0n ? [usdcTo(owner, feeTo!.ata, fee)] : [];
  const tx = await compile(relay.publicKey, [relay.publicKey, owner], [...budget, ...openFee, ...body, ...repay], luts);
  await simulateOk(tx);
  tx.sign([relay]);
  return {
    txBase64: Buffer.from(tx.serialize()).toString('base64'), msgHash: msgHash(tx), feePayer: relay.publicKey.toBase58(), feeMode: 'usdc',
    quote, swapUsd6, networkFeeUsd6: fee, networkFeeLamports: gas + rent,
  };
}

/** sol: the buyer's wallet pays gas and the new token account's rent. Only the buyer signs. */
export async function buildSwapSol(b: BuyIn): Promise<BuiltFeeSwap> {
  const owner = new PublicKey(b.owner);
  const { ata, rent, program } = await ataRent(b.owner, b.mint);
  const need = maxGas(1) + rent + KEEP_LAMPORTS;
  const bal = await solRpc().getBalance(owner);
  if (bal < need) throw new ApiError('INSUFFICIENT_FREE', { where: 'sol_gas', reason: 'not_enough_sol', balanceLamports: String(bal), needLamports: String(need) });
  const swapUsd6 = b.amountUsd6 < b.haveUsd6 ? b.amountUsd6 : b.haveUsd6;
  const dest = await feeDestination();
  // The buyer never pays to open Ownback's account: no Ownback fee here until it exists.
  const { quote, budget, body, luts } = await swapIxs(b, swapUsd6, ata, dest?.exists ? dest : null);
  const create = rent > 0 ? [createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, new PublicKey(b.mint), program)] : [];
  const tx = await compile(owner, [owner], [...budget, ...create, ...body], luts);
  await simulateOk(tx);
  const gas = gasLamports(budget.map((i) => ({ programId: i.programId.toBase58(), data: i.data })), 1);
  return {
    txBase64: Buffer.from(tx.serialize()).toString('base64'), msgHash: msgHash(tx), feePayer: owner.toBase58(), feeMode: 'sol',
    quote, swapUsd6, networkFeeLamports: gas + rent,
  };
}

/** gasless: Jupiter Ultra builds it; someone other than the buyer must be fee payer, or we refuse. */
export async function buildSwapGasless(b: BuyIn): Promise<BuiltFeeSwap> {
  // D47: Ultra can't hold a swap to one exchange, and switching silently is never allowed.
  if (b.dexes) throw new ApiError('VALIDATION', { reason: 'gasless_unavailable', why: 'picked_exchange' });
  const o = await ultraOrder(SOL_USDC, b.mint, b.amountUsd6, b.owner);
  if ('why' in o) throw new ApiError('UPSTREAM', { reason: 'quote_failed', why: scrubWhy(o.why) });
  if (!o.transaction || !o.gasless) {
    const min = ultraMinUsd6(o.errorMessage);
    throw new ApiError('VALIDATION', { reason: 'gasless_unavailable', why: o.gasless ? 'no_tx' : 'not_gasless', ...(min ? { minUsd6: min.toString() } : {}) });
  }
  const tx = VersionedTransaction.deserialize(Buffer.from(o.transaction, 'base64'));
  const n = tx.message.header.numRequiredSignatures;
  const signers = tx.message.staticAccountKeys.slice(0, n).map((k) => k.toBase58());
  if (!signers.includes(b.owner) || signers[0] === b.owner) throw new ApiError('UPSTREAM', { reason: 'unexpected_signers', signers: n });
  return {
    txBase64: o.transaction, msgHash: msgHash(tx), feePayer: signers[0]!, feeMode: 'gasless',
    quote: { outAmount: o.outAmount, routePlan: o.routePlan }, swapUsd6: b.amountUsd6, jupiterFeeBps: o.feeBps, requestId: o.requestId,
  };
}

export const buildFeeSwap = (mode: FeeMode, b: BuyIn) =>
  mode === 'usdc' ? buildSwapUsdc(b) : mode === 'sol' ? buildSwapSol(b) : buildSwapGasless(b);

/** The buyer's signature is there and the message is the one we stored (others, e.g. Jupiter's, may sign after). */
export function checkOwnerSigned(signedBase64: string, expectedHash: string, owner: string): VersionedTransaction {
  let tx: VersionedTransaction;
  try { tx = VersionedTransaction.deserialize(Buffer.from(signedBase64, 'base64')); } catch { throw new ApiError('BAD_SIGNATURE'); }
  if (msgHash(tx) !== expectedHash) throw new ApiError('BAD_SIGNATURE', { reason: 'message_changed' });
  const i = tx.message.staticAccountKeys.slice(0, tx.message.header.numRequiredSignatures).findIndex((k) => k.toBase58() === owner);
  if (i < 0 || tx.signatures[i]!.every((x) => x === 0)) throw new ApiError('BAD_SIGNATURE', { reason: 'missing_signature' });
  return tx;
}

/* ───────── What each choice costs, before the buyer picks ───────── */

const lamportsUsd6 = (l: number, sol: bigint) => setupFeeUsd6(BigInt(l), sol);

export async function feeOptions(owner: string, rows: { assetId: string; mint: string; amountUsd6: bigint; dexes?: string }[]) {
  const c = solRpc();
  const [relay, sol, balance, rents, orders] = await Promise.all([
    relayStatus().catch(() => null),
    solPriceUsd6(),
    c.getBalance(new PublicKey(owner)),
    Promise.all(rows.map((r) => ataRent(owner, r.mint).then((x) => x.rent))),
    Promise.all(rows.map((r) => (r.dexes ? Promise.resolve(null) : ultraOrder(SOL_USDC, r.mint, r.amountUsd6, owner)))),
  ]);
  const rent = rents.reduce((a, b) => a + b, 0);

  const feeTo = await feeDestination();
  const usdcGas = rows.length * maxGas(2);
  const gasUsd6 = rows.reduce((s) => s + lamportsUsd6(maxGas(2), sol), 0n);
  const rentUsd6 = rents.reduce((s, r) => s + lamportsUsd6(r, sol), 0n);

  const solGas = rows.length * maxGas(1);
  const need = solGas + rent + KEEP_LAMPORTS;

  const gaslessRows = rows.map((r, i) => {
    const o = orders[i];
    if (!o) return { assetId: r.assetId, ok: false, reason: 'picked_exchange' };
    if ('why' in o) return { assetId: r.assetId, ok: false, reason: 'jupiter_unavailable' };
    const min = ultraMinUsd6(o.errorMessage);
    const ok = !!o.transaction && o.gasless;
    return {
      assetId: r.assetId, ok, router: o.router,
      ...(ok ? {} : { reason: min ? 'below_minimum' : o.gasless ? 'no_route' : 'not_gasless' }),
      ...(min ? { minUsd6: min.toString() } : {}),
      feeBps: o.feeBps,
      feeUsd6: ((r.amountUsd6 * BigInt(o.feeBps)) / 10_000n).toString(),
      gas: {
        signatureLamports: o.signatureFeeLamports, signaturePaidBy: payerLabel(o.signatureFeeLamports, o.signatureFeePayer, owner),
        priorityLamports: o.prioritizationFeeLamports, priorityPaidBy: payerLabel(o.prioritizationFeeLamports, o.prioritizationFeePayer, owner),
        rentLamports: o.rentFeeLamports, rentPaidBy: payerLabel(o.rentFeeLamports, o.rentFeePayer, owner),
      },
    };
  });
  const mins = gaslessRows.map((r) => ('minUsd6' in r && r.minUsd6 ? BigInt(r.minUsd6) : 0n));
  const minUsd6 = mins.reduce((a, b) => (b > a ? b : a), 0n);

  return {
    solPriceUsd6: sol.toString(),
    usdc: {
      available: !!relay?.ok,
      ...(relay?.ok ? {} : { reason: relay ? 'relay_low' : 'relay_not_configured' }),
      ...(relay ? { relay } : {}),
      charged: !!feeTo,
      gasLamports: usdcGas, rentLamports: rent,
      gasUsd6: (feeTo ? gasUsd6 : 0n).toString(), rentUsd6: (feeTo ? rentUsd6 : 0n).toString(), totalUsd6: (feeTo ? gasUsd6 + rentUsd6 : 0n).toString(),
    },
    sol: {
      available: balance >= need,
      ...(balance >= need ? {} : { reason: 'not_enough_sol' }),
      address: owner, balanceLamports: String(balance), needLamports: String(need), gasLamports: solGas, rentLamports: rent, keepLamports: KEEP_LAMPORTS,
      needUsd6: lamportsUsd6(solGas + rent, sol).toString(),
    },
    gasless: {
      available: gaslessRows.length > 0 && gaslessRows.every((r) => r.ok),
      ...(gaslessRows.every((r) => r.ok) ? {} : { reason: gaslessRows.find((r) => !r.ok)?.reason }),
      ...(minUsd6 > 0n ? { minUsd6: minUsd6.toString() } : {}),
      rows: gaslessRows,
    },
  };
}

/** Who pays a gasless cost, in words the UI can show (never the buyer's address). */
function payerLabel(lamports: number, payer: string | null, owner: string): 'you' | 'jupiter' | 'none' {
  if (!lamports) return 'none';
  return !payer || payer === owner ? 'you' : 'jupiter'; // no payer named = the taker pays
}

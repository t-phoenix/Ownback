/**
 * Phase-0 gate for D49 loans: builds real lender instructions for a real xStock holder, compiles them with the
 * Ownback relay as fee payer and SIMULATES on mainnet (sigVerify off). Nothing is signed or sent; no keys needed.
 * Run: RPC_SOLANA=… RELAY_SOL_ADDRESS=… npx tsx scripts/loan-sim.ts
 */
import {
  AddressLookupTableAccount, Connection, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction,
} from '@solana/web3.js';
import { SystemProgram } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';

const rpc = new Connection(process.env.RPC_SOLANA || 'https://api.mainnet-beta.solana.com', 'confirmed');
const relay = new PublicKey(process.env.RELAY_SOL_ADDRESS || 'DakifiCe43yFhZTctiAEMh4bRT7ZYwFJbBC7fMsMARwN');
const NVDAX = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';

type ApiIx = { programId: string; accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; data: string };
type KitIx = { programAddress: string; accounts?: { address: string; role: string }[]; data?: string };
const toIx = (i: ApiIx | KitIx) => 'programId' in i
  ? new TransactionInstruction({
    programId: new PublicKey(i.programId),
    keys: i.accounts.map(a => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(i.data, 'base64'),
  })
  : new TransactionInstruction({
    programId: new PublicKey(i.programAddress),
    keys: (i.accounts ?? []).map(a => ({ pubkey: new PublicKey(a.address), isSigner: a.role.includes('SIGNER'), isWritable: a.role.startsWith('WRITABLE') })),
    data: Buffer.from(i.data ?? '', 'base64'),
  });

const JH: Record<string, string> = { 'content-type': 'application/json', ...(process.env.JUPITER_API_KEY ? { 'x-api-key': process.env.JUPITER_API_KEY } : {}) };
async function alts(addrs: string[]) {
  const out: AddressLookupTableAccount[] = [];
  for (const a of addrs) { const r = await rpc.getAddressLookupTable(new PublicKey(a)); if (r.value) out.push(r.value); }
  return out;
}

/** A wallet (on-curve owner) whose NVDAx sits in its ATA. */
async function holder(mint: string, minRaw: bigint) {
  const big = await rpc.getTokenLargestAccounts(new PublicKey(mint));
  for (const acc of big.value) {
    const info = await rpc.getParsedAccountInfo(acc.address);
    const owner = (info.value?.data as { parsed?: { info?: { owner?: string } } })?.parsed?.info?.owner;
    if (!owner || !PublicKey.isOnCurve(new PublicKey(owner).toBytes())) continue;
    if (!getAssociatedTokenAddressSync(new PublicKey(mint), new PublicKey(owner), false, TOKEN_2022_PROGRAM_ID).equals(acc.address)) continue;
    if (BigInt(acc.amount) >= minRaw) return { owner, raw: BigInt(acc.amount) };
  }
  throw new Error('no holder found');
}

/** Simulate with a generous relay→user top-up to measure rent, then again with the exact top-up: user net SOL must be 0. */
async function simulateTopped(label: string, ixs: TransactionInstruction[], lut: AddressLookupTableAccount[], user: string) {
  const T = 30_000_000; // the relay itself only holds ~0.038 SOL today
  const top = (n: number) => SystemProgram.transfer({ fromPubkey: relay, toPubkey: new PublicKey(user), lamports: n });
  const a = await simulate(`${label} · probe`, [top(T), ...ixs], lut, user);
  const rent = T - a.userDelta; // user got T, spent rent
  console.log('rent the user side needs', rent, 'lamports');
  return rent > 0 ? simulate(`${label} · exact top-up ${rent}`, [top(rent), ...ixs], lut, user) : simulate(label, ixs, lut, user);
}

async function simulate(label: string, ixs: TransactionInstruction[], lut: AddressLookupTableAccount[], user: string) {
  const { blockhash } = await rpc.getLatestBlockhash();
  const msg = new TransactionMessage({ payerKey: relay, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(lut);
  const tx = new VersionedTransaction(msg);
  const signers = msg.staticAccountKeys.slice(0, msg.header.numRequiredSignatures).map(k => k.toBase58());
  const watch = [relay.toBase58(), user];
  const pre = await Promise.all(watch.map(a => rpc.getBalance(new PublicKey(a))));
  const sim = await rpc.simulateTransaction(tx, {
    sigVerify: false, replaceRecentBlockhash: true, accounts: { addresses: watch, encoding: 'base64' },
  });
  const post = sim.value.accounts?.map(a => a?.lamports ?? 0) ?? [];
  console.log(`\n== ${label}`);
  console.log('size', tx.serialize().length, 'bytes · signers', signers);
  console.log('err', JSON.stringify(sim.value.err), '· CU', sim.value.unitsConsumed);
  console.log('relay Δlamports', post[0] - pre[0], '· user Δlamports', post[1] - pre[1]);
  if (sim.value.err) console.log(sim.value.logs?.slice(-12).join('\n'));
  return { err: sim.value.err, relayDelta: post[0] - pre[0], userDelta: post[1] - pre[1] };
}

async function jupiter() {
  const vaults = await (await fetch('https://api.jup.ag/lend/v1/borrow/vaults', { headers: JH })).json() as { id: number; supplyToken: { address: string }; borrowToken: { symbol: string } }[];
  const v = vaults.find(x => x.supplyToken.address === NVDAX && x.borrowToken.symbol === 'USDC')!;
  const h = await holder(NVDAX, 2_000_000n); // ≥ 0.02 NVDAx (8 dp)
  console.log('jupiter vault', v.id, 'holder', h.owner.slice(0, 6) + '…', 'raw', h.raw);
  const col = 2_000_000n; // 0.02 NVDAx ≈ $2.6
  const body = { vaultId: v.id, positionId: 0, signer: h.owner, positionOwner: h.owner, colAmount: col.toString(), debtAmount: '1100000' };
  const res = await fetch('https://api.jup.ag/lend/v1/borrow/operate-instructions', {
    method: 'POST', headers: JH, body: JSON.stringify(body),
  });
  const j = await res.json() as { nftId: number; instructions: ApiIx[]; addressLookupTableAddresses: string[] };
  if (!res.ok) { console.log('jupiter http', res.status, j); return; }
  console.log('nftId', j.nftId, 'ixs', j.instructions.length, 'luts', j.addressLookupTableAddresses?.length,
    'programs', [...new Set(j.instructions.map(i => i.programId))]);
  for (const i of j.instructions) console.log('  ix', i.programId.slice(0, 8), 'signers', i.accounts.filter(a => a.isSigner).map(a => a.pubkey.slice(0, 6)));
  await simulateTopped('jupiter open+deposit+borrow (relay payer)', j.instructions.map(toIx), await alts(j.addressLookupTableAddresses ?? []), h.owner);

  // Existing position: find a recent vault user, then repay-all + withdraw-all (close) and a partial repay.
  const vaultAddr = (vaults as unknown as { id: number; address: string }[]).find(x => x.id === v.id)!.address;
  const sigs = await rpc.getSignaturesForAddress(new PublicKey(vaultAddr), { limit: 100 });
  for (const s of sigs) {
    const tx = await rpc.getTransaction(s.signature, { maxSupportedTransactionVersion: 1 as 0 });
    const who = tx?.transaction.message.staticAccountKeys[0]?.toBase58();
    if (!who) continue;
    const pos = await (await fetch(`https://api.jup.ag/lend/v1/borrow/positions?users=${who}`, { headers: JH })).json() as { id?: number; nftId?: number; vaultId?: number; vault?: { id: number }; supply: string; borrow: string }[];
    const mine = (Array.isArray(pos) ? pos : []).find(p => (p.vaultId ?? p.vault?.id) === v.id && BigInt(p.borrow || '0') > 0n);
    if (!mine) continue;
    if (BigInt(mine.borrow) > 50_000_000n) continue; // keep the whale top-up small
    const fund = await whaleUsdc(who, BigInt(mine.borrow) * 2n + 2_000_000n);
    console.log('\nexisting position keys', Object.keys(mine).join(','));
    const pid = mine.nftId ?? mine.id;
    console.log('existing position', pid, 'supply', mine.supply, 'borrow', mine.borrow);
    for (const [label, col, debt] of [['repay 1 USDC', '0', '-1000000'], ['close: repay all + withdraw all', MIN_I128, MIN_I128]] as const) {
      const r = await fetch('https://api.jup.ag/lend/v1/borrow/operate-instructions', {
        method: 'POST', headers: JH,
        body: JSON.stringify({ vaultId: v.id, positionId: pid, signer: who, positionOwner: who, colAmount: col, debtAmount: debt }),
      });
      const jj = await r.json() as { instructions: ApiIx[]; addressLookupTableAddresses: string[] };
      if (!r.ok) { console.log(label, r.status, JSON.stringify(jj).slice(0, 300)); continue; }
      await simulate(`jupiter ${label} (sim-only whale USDC first)`, [...fund, ...jj.instructions.map(toIx)], await alts(jj.addressLookupTableAddresses ?? []), who);
    }
    return;
  }
  console.log('no existing borrower found in recent vault txs');
}
/** Simulation-only: move USDC from a large holder to `to` (no signature check in simulate). */
async function whaleUsdc(to: string, raw: bigint) {
  const { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction } = await import('@solana/spl-token');
  const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
  const big = await rpc.getTokenLargestAccounts(USDC);
  let from: { ata: PublicKey; owner: PublicKey } | null = null;
  for (const a of big.value) {
    const info = await rpc.getParsedAccountInfo(a.address);
    const o = (info.value?.data as { parsed?: { info?: { owner?: string } } })?.parsed?.info?.owner;
    if (o && PublicKey.isOnCurve(new PublicKey(o).toBytes())) { from = { ata: a.address, owner: new PublicKey(o) }; break; }
  }
  if (!from) throw new Error('no usdc whale');
  const toAta = getAssociatedTokenAddressSync(USDC, new PublicKey(to));
  return [
    createAssociatedTokenAccountIdempotentInstruction(relay, toAta, new PublicKey(to), USDC),
    createTransferCheckedInstruction(from.ata, USDC, toAta, from.owner, raw, 6),
  ];
}
const MIN_I128 = '-170141183460469231731687303715884105728';

async function kamino() {
  const market = '5wJeMrUYECGq41fxRESKALVcHnNX26TAWy4W98yULsua';
  const owner = await rpc.getAccountInfo(new PublicKey(market));
  console.log('\nkamino market owner program', owner?.owner.toBase58());
  const metrics = await (await fetch(`https://api.kamino.finance/kamino-market/${market}/reserves/metrics?env=mainnet-beta`)).json() as { reserve: string; liquidityToken: string; liquidityTokenMint: string; maxLtv: string; borrowApy: string }[];
  console.log('reserves', metrics.map(r => `${r.liquidityToken}:${r.reserve.slice(0, 6)} ltv=${r.maxLtv} bApy=${r.borrowApy}`).join(' | '));
  const nv = metrics.find(r => r.liquidityTokenMint === NVDAX);
  const usdc = metrics.find(r => r.liquidityToken === 'USDC');
  if (!nv || !usdc) { console.log('kamino: no NVDAx or USDC reserve'); return; }
  const h = await holder(NVDAX, 2_000_000n);
  const kix = async (path: string, wallet: string, reserve: string, amount: string) => {
    const res = await fetch(`https://api.kamino.finance/ktx/klend/${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet, market, reserve, amount }),
    });
    const j = await res.json() as { instructions?: KitIx[]; lutsByAddress?: Record<string, string[]>; message?: string };
    if (!res.ok) { console.log(`kamino ${path}`, res.status, j.message); return null; }
    console.log(`kamino ${path}: ${j.instructions!.length} ixs, luts ${Object.keys(j.lutsByAddress ?? {}).length}`, j.instructions!.map(i => i.programAddress.slice(0, 6)).join(' '));
    return { ixs: j.instructions!.map(toIx), lut: await alts(Object.keys(j.lutsByAddress ?? {})) };
  };
  const d = await kix('deposit-instructions', h.owner, nv.reserve, '0.02');
  if (d) await simulateTopped('kamino first deposit (relay payer)', d.ixs, d.lut, h.owner);

  // Existing obligation: a recent signer on the NVDAx reserve.
  const sigs = await rpc.getSignaturesForAddress(new PublicKey(nv.reserve), { limit: 25 });
  for (const s of sigs) {
    const tx = await rpc.getTransaction(s.signature, { maxSupportedTransactionVersion: 1 as 0 });
    const who = tx?.transaction.message.staticAccountKeys[0]?.toBase58();
    if (!who) continue;
    const obs = await (await fetch(`https://api.kamino.finance/kamino-market/${market}/users/${who}/obligations`)).json();
    if (!Array.isArray(obs) || !obs.length) continue;
    console.log('\nkamino obligation sample', JSON.stringify(obs[0]).slice(0, 1500));
    const b = await kix('borrow-instructions', who, usdc.reserve, '1.1');
    if (b) await simulateTopped('kamino borrow 1.1 USDC', b.ixs, b.lut, who);
    const r = await kix('repay-instructions', who, usdc.reserve, '1');
    if (r) await simulate('kamino repay 1 USDC', r.ixs, r.lut, who);
    const w = await kix('withdraw-instructions', who, nv.reserve, '0.001');
    if (w) await simulate('kamino withdraw 0.001 NVDAx', w.ixs, w.lut, who);
    const ra = await kix('repay-instructions', who, usdc.reserve, '18446744073709.551615');
    if (ra) await simulate('kamino repay-all via u64 max decimal', ra.ixs, ra.lut, who);
    // deposit+borrow in one tx (existing obligation)
    const d2 = await kix('deposit-instructions', who, nv.reserve, '0.001');
    // sim-only: give the obligation owner 0.001 NVDAx from the holder first
    const { createAssociatedTokenAccountIdempotentInstruction: cata, createTransferCheckedInstruction: tc } = await import('@solana/spl-token');
    const M = new PublicKey(NVDAX), T22 = TOKEN_2022_PROGRAM_ID;
    const toAta = getAssociatedTokenAddressSync(M, new PublicKey(who), false, T22);
    const fund = [cata(relay, toAta, new PublicKey(who), M, T22),
      tc(getAssociatedTokenAddressSync(M, new PublicKey(h.owner), false, T22), M, toAta, new PublicKey(h.owner), 100_000n, 8, [], T22)];
    if (d2 && b) await simulate('kamino deposit+borrow one tx (sim-only NVDAx first)', [...fund, ...d2.ixs, ...b.ixs.filter(i => !i.programId.equals(new PublicKey('ComputeBudget111111111111111111111111111111')))], [...d2.lut, ...b.lut], who);
    return;
  }
  console.log('no existing kamino obligation found');
}

/** The app's own builder (lenderInstructions + prepareLendTx): exactly what POST /loans/ops would have the user sign. */
async function appPath() {
  const { lenderInstructions } = await import('../src/lib/lend/venues.js');
  const { prepareLendTx } = await import('../src/lib/lend/tx.js');
  // Sim-only fee destination: any existing USDC token account (the real one is OWNBACK_FEE_ACCOUNT, D44).
  const usdcBig = await rpc.getTokenLargestAccounts(new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'));
  process.env.OWNBACK_FEE_ACCOUNT = usdcBig.value[0]!.address.toBase58();
  process.env.OWNBACK_FEE_BPS = '1';
  const h = await holder(NVDAX, 2_000_000n);
  type Step = Parameters<typeof lenderInstructions>[1];
  const run = async (label: string, step: Step, opts: { usdc?: boolean; mint?: string; setup?: boolean | { rentLamports: bigint } }, owner = h.owner) => {
    try {
      const l = await lenderInstructions(owner, step);
      const r = await prepareLendTx(relay, { owner, ixs: l.ixs, luts: l.luts, needs: { usdc: opts.usdc, mint: opts.mint }, chargeSetup: opts.setup ?? false });
      console.log(`APP ${label}: ok · rent ${r.rentLamports} lamports · setup fee $${Number(r.feeUsd6) / 1e6} · ${r.tx.serialize().length} bytes`);
      return r;
    } catch (e) {
      const err = e as { code?: string; details?: unknown };
      console.log(`APP ${label}: FAILED`, err.code ?? '', JSON.stringify(err.details ?? String(e)).slice(0, 400));
      return null;
    }
  };
  const NV_RESERVE = '7B66Az3tJhAo4bLkX8PzTixQ9ZGyHkkjxfVLhF26sP5q';
  await run('jupiter open 0.02 NVDAx + borrow $1.50 (fee charged)', { venue: 'jupiter', marketRef: '80', positionRef: '0', decimals: 8, colRaw: 2_000_000n, debtUsd6: 1_500_000n }, { usdc: true, setup: true });
  const k0 = await run('kamino first deposit 0.02 NVDAx (no fee: nothing borrowed yet)', { venue: 'kamino', marketRef: NV_RESERVE, positionRef: '0', decimals: 8, colRaw: 2_000_000n, debtUsd6: 0n }, { usdc: true });
  if (k0) console.log('APP   kamino step 2 charges the setup fee for', k0.rentLamports, 'lamports');
  const ob = '42844Gsqzg3gQ1J8BkjADbgtdDAuHjBYiEVAeorJExqs';
  await run('kamino borrow $1.10, existing account, rent carried from step 1', { venue: 'kamino', marketRef: NV_RESERVE, positionRef: '0', decimals: 6, colRaw: 0n, debtUsd6: 1_100_000n }, { usdc: true, setup: { rentLamports: 24_465_280n } }, ob);
  await run('kamino withdraw 0.001 NVDAx', { venue: 'kamino', marketRef: NV_RESERVE, positionRef: '0', decimals: 8, colRaw: -100_000n, debtUsd6: 0n }, { mint: NVDAX }, ob);
  // Combined stocks (POST /loans/ops with `assets`): a new stock goes in on its own step. In one tx with the borrow Kamino refuses it (6006).
  const spy = (await (await import('../src/lib/lend/venues.js')).loanMarkets()).find((m) => m.venue === 'kamino' && m.symbol === 'SPYx');
  if (spy) await run('kamino add a second stock (needs SPYx in the wallet: `insufficient funds` = built fine)', { venue: 'kamino', marketRef: spy.ref, positionRef: '0', decimals: spy.decimals, colRaw: 1_000_000n, debtUsd6: 0n }, {}, ob);
}

if (process.argv.includes('--app')) {
  await appPath();
} else {
  await jupiter().catch(e => console.log('jupiter failed', e));
  await kamino().catch(e => console.log('kamino failed', e));
}

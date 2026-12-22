/** Loans end to end on a real database with a small in-memory lender: combined stocks, history, and steps that go wrong half way. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { LendStep, LoanPosition } from '../src/lib/lend/venues.js';

const NV = 'co:nvidia', TS = 'co:tesla', HD = 'co:robinhood';
const TERMS: Record<string, { symbol: string; price: bigint; max: number; liq: number; ref: string }> = {
  [NV]: { symbol: 'NVDAx', price: 100_000_000n, max: 5500, liq: 6500, ref: 'r-nv' },
  [TS]: { symbol: 'TSLAx', price: 200_000_000n, max: 5500, liq: 6500, ref: 'r-ts' },
  [HD]: { symbol: 'HOODx', price: 50_000_000n, max: 3000, liq: 4000, ref: 'r-hd' },
};
const { user, w } = vi.hoisted(() => ({
  user: { id: '', solAddress: '3x86a8mi6ryFNYjAr822YSh6KRGq1YGBJLxoUjx2VUYh' },
  /** The world: wallet, Kamino account, and what the next tx does. */
  w: { usdc: 0n, held: {} as Record<string, bigint>, col: {} as Record<string, bigint>, debt: 0n, acct: false, down: [] as string[], land: 'ok' as 'ok' | 'reject' | 'timeout' | 'lost', noBuild: 0, building: null as null | LendStep, txs: {} as Record<string, { step: LendStep; delta: Record<string, bigint> }>, n: 0 },
}));
const mintOf = (id: string) => verifiedMint(id, 'solana')!.mint;
const kamino = (): LoanPosition[] => {
  const collateral = Object.entries(w.col).filter(([, r]) => r > 0n).map(([assetId, raw]) => ({ assetId, mint: mintOf(assetId), decimals: 8, raw, valueUsd6: (raw * TERMS[assetId]!.price) / 100_000_000n, maxLtvBps: TERMS[assetId]!.max, liqLtvBps: TERMS[assetId]!.liq }));
  const total = collateral.reduce((t, c) => t + c.valueUsd6, 0n), sum = (k: 'maxLtvBps' | 'liqLtvBps') => collateral.reduce((t, c) => t + c.valueUsd6 * BigInt(c[k]), 0n);
  return !collateral.length && !w.debt ? [] : [{ venue: 'kamino', ref: 'xstocks', account: 'ob', collateral, collateralUsd6: total, debtUsd6: w.debt, limitUsd6: sum('maxLtvBps') / 10_000n, maxLtvBps: total ? Number(sum('maxLtvBps') / total) : 0, liqLtvBps: total ? Number(sum('liqLtvBps') / total) : 0, rateBps: 600 }];
};
/** What Kamino does on chain, including its refusal to borrow in the tx that adds a stock new to the account. */
function run(s: LendStep) {
  const asset = Object.keys(TERMS).find((a) => TERMS[a]!.ref === s.marketRef)!;
  const isNew = s.colRaw > 0n && !(w.col[asset]! > 0n);
  if (isNew && s.debtUsd6 > 0n) throw new Error('InvalidAccountInput 6006');
  const delta: Record<string, bigint> = { usdc: 0n };
  if (s.debtAll) { delta.usdc = -w.debt; w.debt = 0n; } else { delta.usdc = s.debtUsd6; w.debt += s.debtUsd6; }
  const move = s.colAll ? -(w.col[asset] ?? 0n) : s.colRaw;
  w.col[asset] = (w.col[asset] ?? 0n) + move; w.held[asset] = (w.held[asset] ?? 0n) - move; delta[mintOf(asset)] = -move;
  w.usdc += delta.usdc; w.acct = true;
  return delta;
}
vi.mock('../src/lib/http.js', async (o) => ({ ...(await o<object>()), requireUser: async () => user, requireCsrf: () => {} }));
vi.mock('../src/lib/lend/venues.js', async (o) => ({
  ...(await o<object>()), lendingEnabled: () => true, hasKaminoObligation: async () => w.acct,
  loanMarkets: async () => Object.entries(TERMS).map(([assetId, t]) => ({ venue: 'kamino', assetId, mint: mintOf(assetId), decimals: 8, symbol: t.symbol, ref: t.ref, maxLtvBps: t.max, liqLtvBps: t.liq, rateBps: 600, minBorrowUsd6: 0n, availableUsd6: 1_000_000_000_000n, paused: false, priceUsd6: t.price })),
  readPositions: async () => (w.down.length ? { positions: [], down: w.down } : { positions: kamino(), down: [] }),
  lenderInstructions: async (_o: string, s: LendStep) => { w.building = s; return { ixs: [], luts: [] }; },
}));
vi.mock('../src/lib/lend/tx.js', async (o) => ({ ...(await o<object>()), buildLendTx: async () => {
  if (w.noBuild > 0) { w.noBuild--; const { ApiError } = await import('../src/shared/errors.js'); throw new ApiError('UPSTREAM', { reason: 'loan_sim_failed' }); }
  const id = `tx${++w.n}`; w.txs[id] = { step: w.building!, delta: {} };
  return { txBase64: id, msgHash: id, feePayer: 'relay', rentLamports: 0n, feeUsd6: 0n };
} }));
vi.mock('../src/lib/jupiter-swap.js', async (o) => {
  const real = await o<typeof import('../src/lib/jupiter-swap.js')>();
  return { ...real, txIdOf: (t: string) => t, tokenBalanceRaw: async () => w.usdc,
    submitSigned: async (t: string) => {
      const { ApiError } = await import('../src/shared/errors.js');
      if (w.land === 'reject') throw new ApiError('TX_REVERTED');
      if (w.land !== 'lost') w.txs[t]!.delta = run(w.txs[t]!.step);
      if (w.land !== 'ok') throw new ApiError('TX_NOT_FOUND');
      return t;
    },
    tokenDeltaInTx: async (t: string, _o: string, mint: string) => w.txs[t]!.delta[mint === 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' ? 'usdc' : mint] ?? 0n,
    solRpc: () => ({ getSignatureStatuses: async ([t]: string[]) => ({ value: [Object.keys(w.txs[t!]?.delta ?? {}).length ? { confirmationStatus: 'confirmed', err: null } : null] }) }) };
});
vi.mock('../src/routes/sells.js', async (o) => ({ ...(await o<object>()), heldRaw: async (_u: unknown, a: string) => w.held[a] ?? 0n }));
vi.mock('../src/lib/jupiter-price.js', async (o) => ({ ...(await o<object>()), jupiterPriceUsd6: async () => 180_000_000n }));

const { verifiedMint } = await import('../src/shared/assets.js');
const { getSql } = await import('../src/db/client.js');
const { loanRoutes } = await import('../src/routes/loans.js');
const { addUser, testDb } = await import('./helpers/db.js');
const env = { ...process.env };
let stop: () => Promise<void>;
beforeAll(async () => { process.env.MOCK_CHAIN = '0'; stop = (await testDb()).stop; }, 60_000);
afterAll(async () => { await stop(); process.env = env; });
beforeEach(async () => {
  await getSql()`DELETE FROM users`; user.id = await addUser();
  Object.assign(w, { usdc: 0n, held: { [NV]: 300_000_000n, [TS]: 100_000_000n, [HD]: 200_000_000n }, col: {}, debt: 0n, acct: false, down: [], land: 'ok', noBuild: 0, txs: {}, n: 0 });
});
const call = async (method: string, path: string, body?: unknown) => { const r = await loanRoutes.request(path, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }); return { status: r.status, body: await r.json() as any }; };
/** Do an op the way the app does: sign every step until the server says done. */
async function go(body: object): Promise<{ status: number; body: any; signed?: number; opId?: string }> {
  let r = await call('POST', '/loans/ops', body);
  if (r.status !== 200) return r;
  const { opId } = r.body; let signed = 0;
  do { signed++; r = await call('POST', `/loans/ops/${opId}/submit`, { signedTx: r.body.action.txBase64 }); } while (r.status === 200 && r.body.status === 'next');
  return { ...r, signed, opId };
}
const loans = async () => (await call('GET', '/loans?all=1')).body;
const history = async () => (await call('GET', '/loans/history')).body;
const COMBO = { kind: 'open', venue: 'kamino', assets: [{ assetId: NV }, { assetId: TS, colQty: '0.5' }, { assetId: HD }], usd6: '100000000' };
const later = (id: string, sec: number) => getSql()`UPDATE loan_ops SET steps = jsonb_set(steps, ARRAY[step::text, 'sentAt'], to_jsonb(${new Date(Date.now() - sec * 1000).toISOString()}::text)) WHERE id = ${id}::uuid`;

it('three stocks back one Kamino loan: each goes in on its own step, then the borrow; every screen agrees', async () => {
  const r = await go(COMBO);
  expect(r.body).toMatchObject({ status: 'done', usdcDeltaUsd6: '100000000' });
  expect(r.signed).toBe(4);
  const { loans: [l], owedUsd6 } = await loans();
  expect(owedUsd6).toBe('100000000');
  // $300 + $100 at 55/65%, $100 at 30/40% → max 50%, sold at 60%. Limit $250 less the 0.5-point buffer on $500.
  expect(l).toMatchObject({ collateralUsd6: '500000000', maxLtvBps: 5000, liqLtvBps: 6000, ltvBps: 2000, health: 'safe', borrowLimitUsd6: '247500000', borrowRoomUsd6: '147500000', principalUsd6: '100000000', interestUsd6: '0' });
  expect(l.collateral.map((c: any) => [c.token, c.qty])).toEqual([['NVDAx', '3'], ['TSLAx', '0.5'], ['HOODx', '2']]);
  const h = await history();
  expect(h.items).toHaveLength(1);
  expect(h.items[0]).toMatchObject({ kind: 'open', debtUsd6: '100000000', assets: [{ token: 'NVDAx', qty: '3' }, { token: 'TSLAx', qty: '0.5' }, { token: 'HOODx', qty: '2' }] });
  expect(h.lifetime).toMatchObject({ borrowedUsd6: '100000000', repaidUsd6: '0' });
  expect((await call('GET', `/loans/${l.loanId}`)).body.history).toHaveLength(1);
  const [ev] = await getSql()<{ payload: any }[]>`SELECT * FROM events WHERE user_id = ${user.id}::uuid AND kind = 'loan_opened'`;
  expect(ev).toBeTruthy();
});

it('the limit is the sum of each stock at its own max, and the server says what it is', async () => {
  const r = await call('POST', '/loans/ops', { ...COMBO, usd6: '247510000' });
  expect(r).toMatchObject({ status: 409, body: { error: { code: 'OVER_BORROW_LIMIT', details: { maxUsd6: '247500000' } } } });
  expect((await go({ ...COMBO, usd6: '247500000' })).body.status).toBe('done');
});

it('take back, add, repay and close with several stocks', async () => {
  const { body: { loanId } } = await go(COMBO);
  // $100 owed. NVDAx and TSLAx alone allow $218, so all the HOODx can come out; not all the NVDAx.
  let [l] = (await loans()).loans;
  const by = (t: string) => l.collateral.find((c: any) => c.token === t);
  expect(by('HOODx').withdrawableRaw).toBe(by('HOODx').raw);
  expect(BigInt(by('NVDAx').withdrawableRaw)).toBeLessThan(BigInt(by('NVDAx').raw));
  expect((await go({ kind: 'withdraw', loanId, assetId: HD, all: true })).body.status).toBe('done');
  expect((await call('POST', '/loans/ops', { kind: 'withdraw', loanId, assetId: NV, colQty: '2.9' })).status).toBe(400);
  expect((await go({ kind: 'add', loanId, assetId: HD, colQty: '1' })).body.status).toBe('done');
  expect((await go({ kind: 'repay', loanId, usd6: '40000000' })).body.status).toBe('done');
  [l] = (await loans()).loans;
  expect(l).toMatchObject({ owedUsd6: '60000000', principalUsd6: '60000000' });
  w.debt += 1_000_000n; w.usdc += 2_000_000n; // interest
  expect((await loans()).loans[0]).toMatchObject({ owedUsd6: '61000000', interestUsd6: '1000000' });
  const c = await go({ kind: 'close', loanId });
  expect([c.body.status, c.signed]).toEqual(['done', 3]);
  expect((await loans()).loans).toEqual([]);
  expect(w.held).toEqual({ [NV]: 300_000_000n, [TS]: 100_000_000n, [HD]: 200_000_000n });
  const h = await history();
  expect(h.items.map((x: any) => x.kind)).toEqual(['close', 'repay', 'add', 'withdraw', 'open']);
  expect(h.items[0].assets.map((a: any) => a.qty)).toEqual(['-3', '-0.5', '-1']);
  expect(h.lifetime).toMatchObject({ borrowedUsd6: '100000000', repaidUsd6: '101000000' });
  expect((await call('GET', `/loans/${loanId}`)).body).toMatchObject({ closed: true });
  // Kamino keeps the account: borrowing again reopens the same loan, and its old principal nets to nothing owed.
  expect((await go({ kind: 'open', venue: 'kamino', assetId: NV, usd6: '10000000' })).body).toMatchObject({ status: 'done', loanId });
  expect((await loans()).loans[0]).toMatchObject({ owedUsd6: '10000000', interestUsd6: '0' });
});

it('stopping after the first signature: the stock is booked and shown, and they can carry on at once', async () => {
  const s = await call('POST', '/loans/ops', COMBO);
  const n = await call('POST', `/loans/ops/${s.body.opId}/submit`, { signedTx: s.body.action.txBase64 });
  expect(n.body.status).toBe('next'); // and they close the wallet here
  const { loans: [l] } = await loans();
  expect(l.collateral.map((c: any) => c.token)).toEqual(['NVDAx']);
  expect((await history()).items[0]).toMatchObject({ kind: 'open', partial: true, debtUsd6: '0', assets: [{ token: 'NVDAx', qty: '3' }] });
  expect((await go({ kind: 'borrow', loanId: l.loanId, usd6: '50000000' })).body.status).toBe('done');
  expect((await call('POST', `/loans/ops/${s.body.opId}/submit`, { signedTx: n.body.action.txBase64 })).status).toBe(400); // the old step is dead
  expect(w.debt).toBe(50_000_000n);
  expect((await loans()).loans[0].principalUsd6).toBe('50000000');
});

it('the next step waits for the lender to catch up; if it never does, what landed is kept and named', async () => {
  let s = await call('POST', '/loans/ops', COMBO);
  w.noBuild = 1;
  expect((await call('POST', `/loans/ops/${s.body.opId}/submit`, { signedTx: s.body.action.txBase64 })).body.status).toBe('next');
  await getSql()`DELETE FROM loan_ops`; w.col = {}; w.held[NV] = 300_000_000n;
  s = await call('POST', '/loans/ops', COMBO);
  w.noBuild = 9;
  const r = await call('POST', `/loans/ops/${s.body.opId}/submit`, { signedTx: s.body.action.txBase64 });
  expect(r.body.error).toMatchObject({ code: 'UPSTREAM', details: { reason: 'next_step' } });
  w.noBuild = 0;
  expect((await history()).items[0]).toMatchObject({ partial: true, assets: [{ token: 'NVDAx' }] });
}, 20_000);

it('a tx we stopped waiting for is booked when it landed, and dropped when it did not', async () => {
  const one = { kind: 'open', venue: 'kamino', assetId: NV, usd6: '50000000' };
  const { body: { loanId } } = await go(one);
  w.land = 'timeout';
  let r = await go({ kind: 'borrow', loanId, usd6: '10000000' });
  expect(r.body.error.code).toBe('TX_NOT_FOUND');
  expect((await call('POST', '/loans/ops', { kind: 'borrow', loanId, usd6: '10000000' })).body.error.details.reason).toBe('busy');
  await later(r.opId!, 130);
  expect((await loans()).loans[0]).toMatchObject({ owedUsd6: '60000000', principalUsd6: '60000000', interestUsd6: '0' });
  expect((await history()).items).toHaveLength(2);
  w.land = 'lost';
  r = await go({ kind: 'borrow', loanId, usd6: '20000000' });
  await later(r.opId!, 200);
  w.land = 'ok';
  expect((await loans()).loans[0].owedUsd6).toBe('60000000');
  expect((await history()).items).toHaveLength(2);
  expect((await go({ kind: 'repay', loanId, all: true })).status).toBe(409); // $60 in the wallet, a cent short
});

it('a rejected tx changes nothing and can be tried again right away', async () => {
  w.land = 'reject';
  expect((await go({ kind: 'open', venue: 'kamino', assetId: NV, usd6: '50000000' })).body.error.code).toBe('TX_REVERTED');
  expect((await history()).items).toEqual([]);
  w.land = 'ok';
  expect((await go({ kind: 'open', venue: 'kamino', assetId: NV, usd6: '50000000' })).body.status).toBe('done');
});

it('a loan made on Kamino\'s own site shows on the Loans page; a lender that is down never looks like a closed loan', async () => {
  Object.assign(w, { acct: true, col: { [TS]: 100_000_000n }, debt: 30_000_000n });
  expect((await call('GET', '/loans')).body.loans).toEqual([]); // the cheap read other screens use
  const { loans: [l] } = await loans();
  expect(l).toMatchObject({ owedUsd6: '30000000', principalUsd6: '30000000', interestUsd6: '0' });
  expect((await call('GET', '/loans')).body.loans).toHaveLength(1); // known from now on
  w.down = ['kamino'];
  expect(await loans()).toMatchObject({ loans: [], down: ['Kamino'] });
  expect((await call('GET', `/loans/${l.loanId}`)).status).toBeGreaterThanOrEqual(500);
  expect((await call('POST', '/loans/ops', { kind: 'repay', loanId: l.loanId, usd6: '1000000' })).status).toBeGreaterThanOrEqual(500);
});

it('refuses what the lender would: too many stocks, doubles, several on Jupiter, bad ids', async () => {
  const bad = async (b: object) => (await call('POST', '/loans/ops', { ...COMBO, ...b })).body.error;
  expect((await bad({ venue: 'jupiter' })).details.reason).toBe('one_stock_per_jupiter_loan');
  expect((await bad({ assets: [{ assetId: NV }, { assetId: NV }] })).code).toBe('VALIDATION');
  expect((await bad({ assets: [{ assetId: NV, colQty: '3.1' }] })).code).toBe('VALIDATION');
  expect((await bad({ assets: Array.from({ length: 6 }, () => ({ assetId: NV })) })).code).toBe('VALIDATION');
  expect((await call('GET', '/loans/not-a-loan')).status).toBe(404);
  expect((await call('GET', '/loans/history?before=x')).status).toBe(404);
});

it('history pages 20 at a time without gaps or repeats', async () => {
  const { body: { loanId } } = await go({ kind: 'open', venue: 'kamino', assetId: NV, usd6: '10000000' });
  for (let i = 0; i < 24; i++) await go({ kind: 'borrow', loanId, usd6: '1000000' });
  const a = await history(), b = (await call('GET', `/loans/history?before=${a.nextCursor}`)).body;
  expect([a.items.length, b.items.length, b.nextCursor]).toEqual([20, 5, null]);
  expect(new Set([...a.items, ...b.items].map((x: any) => x.id)).size).toBe(25);
  expect(a.lifetime.borrowedUsd6).toBe('34000000');
});

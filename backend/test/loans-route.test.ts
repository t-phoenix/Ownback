import { describe, expect, it, vi } from 'vitest';

const user = { id: '00000000-0000-0000-0000-000000000001', solAddress: '3x86a8mi6ryFNYjAr822YSh6KRGq1YGBJLxoUjx2VUYh' };
vi.mock('../src/lib/http.js', async (orig) => ({ ...(await orig<typeof import('../src/lib/http.js')>()), requireUser: async () => user, requireCsrf: () => {} }));
// Fake SQL: every query answers "nothing busy / one row".
vi.mock('../src/db/client.js', () => {
  const sql = Object.assign(async () => [{ n: 0, id: '00000000-0000-0000-0000-0000000000aa', venue_ref: '80:1' }], { json: (v: unknown) => v, begin: async (f: (t: unknown) => unknown) => f(sql) });
  return { getSql: () => sql };
});
let paused = false;
let openLoans: unknown[] = [];
vi.mock('../src/lib/lend/venues.js', async (orig) => ({
  ...(await orig<typeof import('../src/lib/lend/venues.js')>()),
  lendingEnabled: () => true,
  hasKaminoObligation: async () => false,
  loanMarkets: async () => [{
    venue: 'jupiter', assetId: 'co:nvidia', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', decimals: 8, symbol: 'NVDAx', ref: '80',
    maxLtvBps: 6_500, liqLtvBps: 7_500, rateBps: 445, minBorrowUsd6: 1_030_419n, availableUsd6: 250_000_000_000n, paused, priceUsd6: 130_000_000n,
  }],
}));
vi.mock('../src/lib/lend/loans.js', async (orig) => ({
  ...(await orig<typeof import('../src/lib/lend/loans.js')>()),
  userLoans: async () => [],
  positionsOf: async () => openLoans,
  positionsRead: async () => ({ positions: openLoans, down: [] }),
  loanIdFor: async () => '00000000-0000-0000-0000-0000000000aa',
}));
vi.mock('../src/routes/sells.js', async (orig) => ({ ...(await orig<typeof import('../src/routes/sells.js')>()), heldRaw: async () => 200_000_000n })); // 2 NVDAx
vi.mock('../src/lib/jupiter-price.js', async (orig) => ({
  ...(await orig<typeof import('../src/lib/jupiter-price.js')>()),
  jupiterPriceUsd6: async (mint: string) => (mint.startsWith('So111') ? 180_000_000n : 130_000_000n),
}));

const { loanRoutes } = await import('../src/routes/loans.js');
const { walletRoutes } = await import('../src/routes/wallet.js');
const open = (usd6: string) => loanRoutes.request('/loans/ops', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'open', venue: 'jupiter', assetId: 'co:nvidia', usd6 }) });

describe('D49 POST /loans/ops (open)', () => {
  it('refuses more than max LTV less the 0.5-point buffer ($260 of NVDAx → $167.70 max)', async () => {
    const r = await open('170000000');
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ error: { code: 'OVER_BORROW_LIMIT', details: { maxUsd6: '167700000' } } });
  });

  it('refuses a first borrow that would not cover the account setup fee plus $1 (17,299,960 lamports at SOL $180 → $3.12 + $1)', async () => {
    const r = await open('3000000');
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ error: { code: 'VALIDATION', details: { reason: 'below_min_borrow', minUsd6: '4120000' } } });
  });

  it('refuses part cents and paused lenders', async () => {
    expect((await open('100000001')).status).toBe(400);
    paused = true;
    const r = await open('100000000');
    paused = false;
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ error: { code: 'LENDING_PAUSED' } });
  });

  it('MOCK_CHAIN: a valid open is booked as done', async () => {
    const r = await open('100000000');
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ status: 'done', loanId: '00000000-0000-0000-0000-0000000000aa' });
  });
});

describe('D49 Delete account with an open loan', () => {
  it('is refused until the loan is closed', async () => {
    openLoans = [{ venue: 'jupiter', ref: '80:1', collateral: [], collateralUsd6: 0n, debtUsd6: 1n, maxLtvBps: 0, liqLtvBps: 0, rateBps: 0 }];
    const r = await walletRoutes.request('/account', { method: 'DELETE' });
    openLoans = [];
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ error: { code: 'VALIDATION', details: { reason: 'open_loans' } } });
  });
});

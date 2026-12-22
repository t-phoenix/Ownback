import { describe, expect, it } from 'vitest';
import * as server from '../src/lib/lend/math.js';
// Loaded by path: the frontend sits outside this package's rootDir, so tsc must not follow it.
const APP = '../../frontend/lib/loan-math.ts';
const app = (await import(APP)) as typeof server;

// The PWA and native app preview a loan with frontend/lib/loan-math.ts; the server decides with lend/math.ts. They must agree.
describe('loan preview maths matches the server', () => {
  const cols = [0n, 1n, 9_999n, 54_720_000n, 91_200_000n, 123_456_789_012n];
  const debts = [0n, 10_000n, 19_010_000n, 40_120_000n, 99_999_990_000n];
  const ltvs = [0, 1, 4400, 6950, 7999, 8000, 9000, 10_000];
  it('ltv, max debt, health and drop', () => {
    for (const c of cols) for (const d of debts) expect(app.ltvBps(d, c)).toBe(server.ltvBps(d, c));
    for (const c of cols) for (const m of [0, 5450, 6950, 7250]) expect(app.maxDebtUsd6(c, m)).toBe(server.maxDebtUsd6(c, m));
    for (const l of ltvs) for (const q of [0, 5000, 6500, 8000]) {
      expect(app.healthBand(l, q)).toBe(server.healthBand(l, q));
      expect(app.dropToLiqBps(l, q)).toBe(server.dropToLiqBps(l, q));
    }
  });
  it('combined loans: limit, room and blended LTV', () => {
    for (const c of cols) for (const m of [0, 40, 5500, 8000]) expect(app.limitPart(c, m)).toBe(server.limitPart(c, m));
    for (const l of cols) for (const d of debts) expect(app.roomUnder(l, d)).toBe(server.roomUnder(l, d));
    const mix = [{ valueUsd6: 91_200_000n, bps: 5500 }, { valueUsd6: 42_550_000n, bps: 7000 }];
    expect(app.blendBps(mix)).toBe(server.blendBps(mix));
    expect(app.blendBps([])).toBe(server.blendBps([]));
  });
  it('liquidation price, interest and value', () => {
    for (const d of debts) for (const raw of [0n, 30_000_000n, 50_000_000n]) for (const q of [0, 6500, 8000]) {
      expect(app.liqPriceUsd6(d, raw, 8, q)).toBe(server.liqPriceUsd6(d, raw, 8, q));
    }
    for (const d of debts) for (const r of [0, 445, 612]) expect(app.monthlyInterestUsd6(d, r)).toBe(server.monthlyInterestUsd6(d, r));
    expect(app.valueOf(30_000_000n, 8, 182_400_000n)).toBe(server.valueOf(30_000_000n, 8, 182_400_000n));
  });
});

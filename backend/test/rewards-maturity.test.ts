import { describe, expect, it } from 'vitest';
import { nextSlot, stepHold, type Hold } from '../src/lib/rewards/maturity.js';
import { pickTier } from '../src/lib/rewards/store.js';

const H = 3_600_000, DAY = 24 * H;
const t0 = Date.UTC(2027, 0, 4, 12);
const at = (ms: number) => new Date(t0 + ms);
const opts = (now: Date) => ({ graceMs: 48 * H, onFail: 'restart' as const, nextSlot: new Date(now.getTime() + 8 * H) });
const fresh: Hold = { state: 'waiting', okSeconds: 0, needSeconds: 14 * 86_400, lastOkAt: null, lowSince: null };
const step = (h: Hold, ok: boolean | null, ms: number, o = {}) => stepHold(h, ok, at(ms), { ...opts(at(ms)), ...o });

describe('maturity clock (docs/20)', () => {
  it('matures after exactly 14 days of good readings, not a minute before', () => {
    let h: Hold = step(fresh, true, 0);
    expect(h).toMatchObject({ state: 'active', okSeconds: 0 });
    for (let i = 1; i < 42; i++) h = step(h, true, i * 8 * H);
    expect(h).toMatchObject({ state: 'active', okSeconds: 14 * 86_400 - 8 * 3600 });
    const last = stepHold(h, true, at(14 * DAY - 1000), opts(at(14 * DAY - 1000)));
    expect(last.state).toBe('active');
    expect(last.nextCheckAt!.getTime()).toBeLessThanOrEqual(at(14 * DAY + 60_000).getTime()); // comes back for the finish, not hours later
    expect(step(h, true, 14 * DAY)).toMatchObject({ state: 'matured', okSeconds: 14 * 86_400, nextCheckAt: null });
  });

  it('our own downtime counts for the user when both ends are good', () => {
    const h = step(fresh, true, 0);
    expect(step(h, true, 5 * DAY)).toMatchObject({ okSeconds: 5 * 86_400 });
  });

  it('a failed reading changes nothing and is retried in 15 minutes', () => {
    const h = step(fresh, true, 0);
    const r = step(h, null, DAY);
    expect(r).toMatchObject({ state: 'active', okSeconds: 0, lastOkAt: at(0) });
    expect(r.nextCheckAt).toEqual(at(DAY + 15 * 60_000));
    expect(step(r, true, DAY + 15 * 60_000).okSeconds).toBe(86_400 + 900);
  });

  it('one low blip is rechecked after 30 minutes and forgotten', () => {
    const h = step(step(fresh, true, 0), true, DAY);
    const low = step(h, false, DAY + 8 * H);
    expect(low).toMatchObject({ state: 'active', okSeconds: 86_400 });
    expect(low.notify).toBeUndefined();
    expect(low.nextCheckAt).toEqual(at(DAY + 8.5 * H));
    expect(step(low, true, DAY + 8.5 * H)).toMatchObject({ state: 'active', okSeconds: 86_400 + 8.5 * 3600, lowSince: null });
  });

  it('a real drop pauses the clock, tells the user once, and a top-up keeps the progress but not the low time', () => {
    const h = step(step(fresh, true, 0), true, 5 * DAY);
    const low = step(step(h, false, 5 * DAY + 8 * H), false, 5 * DAY + 8.5 * H);
    expect(low).toMatchObject({ state: 'below', okSeconds: 5 * 86_400, notify: 'low' });
    const still = step(low, false, 5 * DAY + 16 * H);
    expect(still.notify).toBeUndefined();
    const back = step(still, true, 6 * DAY);
    expect(back).toMatchObject({ state: 'active', okSeconds: 5 * 86_400, lowSince: null });
    expect(step(back, true, 7 * DAY).okSeconds).toBe(6 * 86_400);
  });

  it('starts over after 48 low hours; a sold share fails instead', () => {
    const h = step(step(fresh, true, 0), true, 5 * DAY);
    const low = step(step(h, false, 5 * DAY + 8 * H), false, 5 * DAY + 9 * H);
    const end = 5 * DAY + 8 * H + 48 * H;
    expect(step(low, false, end - 1).state).toBe('below');
    expect(step(low, false, end)).toMatchObject({ state: 'waiting', okSeconds: 0, lastOkAt: null, notify: 'reset' });
    expect(step(low, false, end, { onFail: 'fail' })).toMatchObject({ state: 'failed', nextCheckAt: null });
  });

  it('waiting holds are read about once a day, and finished ones never', () => {
    expect(step(fresh, false, 0).nextCheckAt!.getTime()).toBeGreaterThanOrEqual(at(20 * H).getTime());
    expect(step({ ...fresh, state: 'matured' }, false, 0)).toMatchObject({ state: 'matured', nextCheckAt: null });
  });

  it('slots: always ahead, N a day, the same for everyone', () => {
    for (const n of [1, 3, 24]) {
      let t = new Date(t0), count = 0;
      while (t.getTime() < t0 + 10 * DAY) { const s = nextSlot(t, n); expect(s.getTime()).toBeGreaterThan(t.getTime()); t = s; if (s.getTime() < t0 + 10 * DAY) count++; }
      expect(Math.abs(count - 10 * n)).toBeLessThanOrEqual(1);
    }
  });
});

describe('tiers', () => {
  const tiers = [{ name: 'Saver', minUsd6: '25000000', days: 30, multBps: 11_000 }, { name: 'Builder', minUsd6: '250000000', days: 90, multBps: 12_500 }];
  const days = (n: number, avg: bigint) => Array.from({ length: n }, (_, ago) => ({ ago, avg }));
  it('needs the average and readings on 80% of the days', () => {
    expect(pickTier(tiers, days(23, 30_000_000n))).toBeNull();
    expect(pickTier(tiers, days(24, 30_000_000n))?.name).toBe('Saver');
    expect(pickTier(tiers, days(30, 24_999_999n))).toBeNull();
    expect(pickTier(tiers, days(80, 300_000_000n))?.name).toBe('Builder');
    expect(pickTier(tiers, [])).toBeNull();
  });
  it('one big deposit on the last day is averaged, not taken as is', () => {
    expect(pickTier(tiers, [{ ago: 0, avg: 100_000_000n }, ...days(30, 0n).slice(1)])).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import {
  blendBps, borrowRoomUsd6, dropToLiqBps, healthBand, interestUsd6, liqPriceUsd6, limitPart, ltvBps, maxDebtUsd6, monthlyInterestUsd6, roomUnder, setupFeeUsd6, valueOf, withdrawableRaw,
} from '../src/lib/lend/math.js';

const usd = (n: number) => BigInt(Math.round(n * 1_000_000));

describe('D49 loan maths', () => {
  it('LTV rounds up so risk is never understated', () => {
    expect(ltvBps(usd(50), usd(100))).toBe(5_000);
    expect(ltvBps(usd(1), usd(3))).toBe(3_334);
    expect(ltvBps(0n, usd(100))).toBe(0);
    expect(ltvBps(usd(1), 0n)).toBe(10_000);
  });

  it('max debt is whole cents, floored; room never negative', () => {
    expect(maxDebtUsd6(usd(130.149), 6_500)).toBe(usd(84.59)); // 84.596… → 84.59
    expect(borrowRoomUsd6(usd(100), usd(60), 6_500)).toBe(usd(5));
    expect(borrowRoomUsd6(usd(100), usd(70), 6_500)).toBe(0n);
  });

  it('liquidation price: debt / (qty × liq LTV), rounded up', () => {
    // 2 NVDAx (8 dp), $97.50 owed, liquidation at 75% → $65.00
    expect(liqPriceUsd6(usd(97.5), 200_000_000n, 8, 7_500)).toBe(usd(65));
    expect(liqPriceUsd6(0n, 200_000_000n, 8, 7_500)).toBe(0n);
  });

  it('drop to liquidation and health bands (safe <60% of liq, watch <85%, else at risk)', () => {
    expect(dropToLiqBps(5_000, 7_500)).toBe(3_333);
    expect(dropToLiqBps(8_000, 7_500)).toBe(0);
    expect(dropToLiqBps(0, 7_500)).toBe(10_000);
    expect(healthBand(4_499, 7_500)).toBe('safe');
    expect(healthBand(4_500, 7_500)).toBe('watch');
    expect(healthBand(6_374, 7_500)).toBe('watch');
    expect(healthBand(6_375, 7_500)).toBe('at_risk');
    expect(healthBand(6_500, 7_500)).toBe('at_risk'); // borrowing to Jupiter's NVDAx max is already at risk
  });

  it('interest = owed − principal, never negative; monthly estimate', () => {
    expect(interestUsd6(usd(100.37), usd(100))).toBe(usd(0.37));
    expect(interestUsd6(usd(99), usd(100))).toBe(0n);
    expect(monthlyInterestUsd6(usd(1_000), 445)).toBe(3_657_534n); // ~$3.66 at 4.45%
  });

  it('setup fee: rent at the SOL price, rounded UP to whole cents', () => {
    // 0.0190932 SOL × $180 = $3.436776 → $3.44
    expect(setupFeeUsd6(19_093_200n, usd(180))).toBe(usd(3.44));
    expect(setupFeeUsd6(0n, usd(180))).toBe(0n);
    expect(setupFeeUsd6(1n, usd(180))).toBe(usd(0.01));
  });

  it('withdrawable keeps the loan inside its limit, and counts every stock behind it', () => {
    const raw = 200_000_000n, value = usd(260); // 2 tokens at $130
    const out = withdrawableRaw(raw, value, 6_500, limitPart(value, 6_500), usd(100));
    const at = (left: bigint) => ltvBps(usd(100), valueOf(left, 8, usd(130)));
    expect(at(raw - out)).toBeLessThanOrEqual(6_450);
    expect(at(raw - out - 100_000n)).toBeGreaterThan(6_450);
    expect(withdrawableRaw(raw, value, 6_500, limitPart(value, 6_500), 0n)).toBe(raw);
    expect(withdrawableRaw(raw, value, 6_500, limitPart(value, 6_500), usd(200))).toBe(0n);
    // $260 at 65% + $100 at 30%: the first alone covers a $29 loan, so all of the second can leave.
    const both = limitPart(value, 6_500) + limitPart(usd(100), 3_000);
    expect(withdrawableRaw(50_000_000n, usd(100), 3_000, both, usd(29))).toBe(50_000_000n);
  });

  it('a mix of stocks: limits add up, and the max and sell-off points are weighted by value', () => {
    const parts = [{ valueUsd6: usd(300), bps: 5_500 }, { valueUsd6: usd(100), bps: 3_000 }];
    expect(blendBps(parts)).toBe(4_875);
    expect(blendBps([])).toBe(0);
    expect(limitPart(usd(300), 5_500) + limitPart(usd(100), 3_000)).toBe(usd(193)); // 163.50 + 29.50
    expect(roomUnder(usd(193) + 9_999n, usd(50))).toBe(usd(143));
    expect(roomUnder(usd(10), usd(50))).toBe(0n);
  });
});

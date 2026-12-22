/**
 * D49 loan maths. Pure, bigint only: money is Usd6 (micro-USDC), ratios are basis points (10_000 = 100%).
 */

export type Health = 'safe' | 'watch' | 'at_risk';

/** Debt ÷ collateral value, in bps. 0 collateral with debt = 10_000+ (treated as at risk). */
export function ltvBps(debtUsd6: bigint, collateralUsd6: bigint): number {
  if (debtUsd6 <= 0n) return 0;
  if (collateralUsd6 <= 0n) return 10_000;
  return Number((debtUsd6 * 10_000n + collateralUsd6 - 1n) / collateralUsd6); // round up: never understate risk
}

/** Most that can be owed at `maxLtvBps`, floored to whole cents (D18). */
export function maxDebtUsd6(collateralUsd6: bigint, maxLtvBps: number): bigint {
  const raw = (collateralUsd6 * BigInt(maxLtvBps)) / 10_000n;
  return (raw / 10_000n) * 10_000n;
}

/** How much more can be borrowed now (never negative). */
export function borrowRoomUsd6(collateralUsd6: bigint, debtUsd6: bigint, maxLtvBps: number): bigint {
  const room = maxDebtUsd6(collateralUsd6, maxLtvBps) - debtUsd6;
  return room > 0n ? room : 0n;
}

/**
 * Price per whole token at which the loan hits the liquidation LTV (single-collateral loans).
 * debt = qty × price × liq  →  price = debt ÷ (qty × liq). Rounded up (the warning fires no later than reality).
 */
export function liqPriceUsd6(debtUsd6: bigint, collateralRaw: bigint, decimals: number, liqLtvBps: number): bigint {
  if (debtUsd6 <= 0n || collateralRaw <= 0n || liqLtvBps <= 0) return 0n;
  const num = debtUsd6 * 10n ** BigInt(decimals) * 10_000n;
  const den = collateralRaw * BigInt(liqLtvBps);
  return (num + den - 1n) / den;
}

/** How far (bps) all collateral prices can fall before liquidation: 1 − ltv/liq. 0 when already there. */
export function dropToLiqBps(ltv: number, liqLtvBps: number): number {
  if (ltv <= 0) return 10_000;
  if (liqLtvBps <= 0 || ltv >= liqLtvBps) return 0;
  return Math.floor(((liqLtvBps - ltv) * 10_000) / liqLtvBps);
}

/** Safe under 60% of the liquidation LTV, watch to 85%, at risk above (D49). */
export function healthBand(ltv: number, liqLtvBps: number): Health {
  if (liqLtvBps <= 0) return ltv > 0 ? 'at_risk' : 'safe';
  if (ltv * 100 < liqLtvBps * 60) return 'safe';
  if (ltv * 100 < liqLtvBps * 85) return 'watch';
  return 'at_risk';
}

/** Interest so far = owed now − net principal (borrowed − repaid). Never negative. */
export function interestUsd6(owedUsd6: bigint, principalUsd6: bigint): bigint {
  const i = owedUsd6 - (principalUsd6 > 0n ? principalUsd6 : 0n);
  return i > 0n ? i : 0n;
}

/** Interest over ~30 days at `aprBps` on `debtUsd6`, simple (display only). */
export function monthlyInterestUsd6(debtUsd6: bigint, aprBps: number): bigint {
  return (debtUsd6 * BigInt(aprBps) * 30n) / (10_000n * 365n);
}

/** Account-setup fee: rent lamports at the SOL price, rounded UP to whole cents (D49). */
export function setupFeeUsd6(lamports: bigint, solPriceUsd6: bigint): bigint {
  if (lamports <= 0n || solPriceUsd6 <= 0n) return 0n;
  const usd6 = (lamports * solPriceUsd6 + 999_999_999n) / 1_000_000_000n;
  return ((usd6 + 9_999n) / 10_000n) * 10_000n;
}

/** Value of `raw` tokens at `priceUsd6` per whole token (floored). */
export function valueOf(raw: bigint, decimals: number, priceUsd6: bigint): bigint {
  return (raw * priceUsd6) / 10n ** BigInt(decimals);
}

/** Keep borrows 0.5 points under the lender's max: a price can move between our read and the lender's. */
export const LTV_BUFFER_BPS = 50;

/** What a stock adds to a loan's limit: value × its own max LTV, less the buffer. Not rounded, so parts add up. */
export function limitPart(valueUsd6: bigint, maxLtvBps: number): bigint {
  return (valueUsd6 * BigInt(Math.max(0, maxLtvBps - LTV_BUFFER_BPS))) / 10_000n;
}

/** What can still be borrowed under a limit that is already the sum of its parts, in whole cents. */
export function roomUnder(limitUsd6: bigint, debtUsd6: bigint): bigint {
  const room = (limitUsd6 / 10_000n) * 10_000n - debtUsd6;
  return room > 0n ? room : 0n;
}

/** Value-weighted LTV of a mix of stocks: how a combined loan's max and sell-off point are worked out. Rounded down. */
export function blendBps(parts: { valueUsd6: bigint; bps: number }[]): number {
  const total = parts.reduce((t, p) => t + p.valueUsd6, 0n);
  return total <= 0n ? 0 : Number(parts.reduce((t, p) => t + p.valueUsd6 * BigInt(p.bps), 0n) / total);
}

/** Most of one stock (raw) that can leave while the whole loan stays inside its limit. Other stocks keep counting. */
export function withdrawableRaw(raw: bigint, valueUsd6: bigint, maxLtvBps: number, limitUsd6: bigint, debtUsd6: bigint): bigint {
  if (debtUsd6 <= 0n) return raw;
  const spare = limitUsd6 - debtUsd6;
  if (spare <= 0n || valueUsd6 <= 0n || maxLtvBps <= LTV_BUFFER_BPS) return 0n;
  const out = (spare * 10_000n * raw) / (BigInt(maxLtvBps - LTV_BUFFER_BPS) * valueUsd6);
  return out < raw ? out : raw;
}

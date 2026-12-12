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

/** Largest collateral (raw) that can leave while staying at or under max LTV. */
export function withdrawableRaw(collateralRaw: bigint, decimals: number, priceUsd6: bigint, debtUsd6: bigint, maxLtvBps: number): bigint {
  if (debtUsd6 <= 0n) return collateralRaw;
  if (priceUsd6 <= 0n || maxLtvBps <= 0) return 0n;
  // keep ≥ debt ÷ maxLtv of value, rounded up
  const keepUsd6 = (debtUsd6 * 10_000n + BigInt(maxLtvBps) - 1n) / BigInt(maxLtvBps);
  const keepRaw = (keepUsd6 * 10n ** BigInt(decimals) + priceUsd6 - 1n) / priceUsd6;
  const free = collateralRaw - keepRaw;
  return free > 0n ? free : 0n;
}

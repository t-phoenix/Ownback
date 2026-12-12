/** D49 preview maths: a copy of backend/src/lib/lend/math.ts (bigint, bps). backend/test/lend-math.test.ts checks they agree. No imports, so the backend test can load it. */
export type LoanHealth = "safe" | "watch" | "at_risk";

/** Same buffer as the server (LTV_BUFFER_BPS): a borrow never starts right at the lender's max. */
export const LTV_BUFFER_BPS = 50;

export const ltvBps = (debt: bigint, col: bigint) => debt <= 0n ? 0 : col <= 0n ? 10_000 : Number((debt * 10_000n + col - 1n) / col);
export const maxDebtUsd6 = (col: bigint, maxLtvBps: number) => ((col * BigInt(Math.max(0, maxLtvBps))) / 10_000n / 10_000n) * 10_000n;
export const valueOf = (raw: bigint, decimals: number, priceUsd6: bigint) => (raw * priceUsd6) / 10n ** BigInt(decimals);
export function liqPriceUsd6(debt: bigint, raw: bigint, decimals: number, liqLtvBps: number): bigint {
  if (debt <= 0n || raw <= 0n || liqLtvBps <= 0) return 0n;
  const num = debt * 10n ** BigInt(decimals) * 10_000n, den = raw * BigInt(liqLtvBps);
  return (num + den - 1n) / den;
}
export const dropToLiqBps = (ltv: number, liq: number) => ltv <= 0 ? 10_000 : liq <= 0 || ltv >= liq ? 0 : Math.floor(((liq - ltv) * 10_000) / liq);
export const healthBand = (ltv: number, liq: number): LoanHealth => liq <= 0 ? (ltv > 0 ? "at_risk" : "safe") : ltv * 100 < liq * 60 ? "safe" : ltv * 100 < liq * 85 ? "watch" : "at_risk";
export const monthlyInterestUsd6 = (debt: bigint, aprBps: number) => (debt * BigInt(aprBps) * 30n) / (10_000n * 365n);


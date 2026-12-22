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

/** What a stock adds to a loan's limit: value × its own max LTV, less the buffer. */
export const limitPart = (valueUsd6: bigint, maxLtvBps: number) => (valueUsd6 * BigInt(Math.max(0, maxLtvBps - LTV_BUFFER_BPS))) / 10_000n;
export function roomUnder(limitUsd6: bigint, debtUsd6: bigint): bigint {
  const room = (limitUsd6 / 10_000n) * 10_000n - debtUsd6;
  return room > 0n ? room : 0n;
}
/** Value-weighted LTV of a mix of stocks (how a combined Kamino loan's max and sell-off point work). */
export function blendBps(parts: { valueUsd6: bigint; bps: number }[]): number {
  const total = parts.reduce((t, p) => t + p.valueUsd6, 0n);
  return total <= 0n ? 0 : Number(parts.reduce((t, p) => t + p.valueUsd6 * BigInt(p.bps), 0n) / total);
}

type LoanNow = { collateralUsd6: string; owedUsd6: string; borrowLimitUsd6: string; maxLtvBps: number; liqLtvBps: number };
/** A loan after locking `add` on top of what already backs it: everything the Borrow page shows. */
export function afterAdding(loan: LoanNow | undefined, add: { valueUsd6: bigint; maxLtvBps: number; liqLtvBps: number }[]) {
  const col = BigInt(loan?.collateralUsd6 ?? "0"), owed = BigInt(loan?.owedUsd6 ?? "0");
  const mix = (k: "maxLtvBps" | "liqLtvBps") => blendBps([...(loan ? [{ valueUsd6: col, bps: loan[k] }] : []), ...add.map(a => ({ valueUsd6: a.valueUsd6, bps: a[k] }))]);
  return {
    owedUsd6: owed, collateralUsd6: add.reduce((t, a) => t + a.valueUsd6, col), maxLtvBps: mix("maxLtvBps"), liqLtvBps: mix("liqLtvBps"),
    roomUsd6: roomUnder(add.reduce((t, a) => t + limitPart(a.valueUsd6, a.maxLtvBps), BigInt(loan?.borrowLimitUsd6 ?? "0")), owed),
  };
}

/** Totals over every open loan. The rate is weighted by what is owed. */
export function loanTotals(loans: { collateralUsd6: string; owedUsd6: string; interestUsd6: string; borrowRoomUsd6: string; rateBps: number }[]) {
  const sum = (k: "collateralUsd6" | "owedUsd6" | "interestUsd6" | "borrowRoomUsd6") => loans.reduce((t, l) => t + BigInt(l[k]), 0n);
  const owed = sum("owedUsd6"), collateral = sum("collateralUsd6");
  return {
    collateral, owed, net: collateral - owed, interest: sum("interestUsd6"), room: sum("borrowRoomUsd6"),
    rateBps: owed > 0n ? Number(loans.reduce((t, l) => t + BigInt(l.owedUsd6) * BigInt(l.rateBps), 0n) / owed) : 0,
    monthly: loans.reduce((t, l) => t + monthlyInterestUsd6(BigInt(l.owedUsd6), l.rateBps), 0n),
  };
}

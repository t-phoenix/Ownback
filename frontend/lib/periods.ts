/** Date ranges and CSV for Insights, kept pure (periods.check.ts). Days are YYYY-MM-DD in the user's own calendar. */
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export type Period = "month" | "last" | "quarter" | "year" | "all";
export function rangeOf(p: Period, now = new Date()): { from: string; to: string } {
  const y = now.getFullYear(), m = now.getMonth(), to = dayOf(now);
  if (p === "last") return { from: dayOf(new Date(y, m - 1, 1)), to: dayOf(new Date(y, m, 0)) };
  return { from: p === "month" ? dayOf(new Date(y, m, 1)) : p === "quarter" ? dayOf(new Date(y, m - 2, 1)) : p === "year" ? `${y}-01-01` : dayOf(new Date(y - 10, m, 1)), to };
}
/** Shop names come from emails: a cell starting with = + - @ would run as a formula in a spreadsheet. */
export const csvOf = (rows: (string | undefined)[][]) => rows.map(r => r.map(c => { const s = c ?? ""; return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; }).join(",")).join("\r\n");
/** Micro-dollars as plain "12.34" for a spreadsheet, sign kept. */
export const plainUsd = (usd6: string) => { const neg = usd6.startsWith("-"), c = (BigInt(neg ? usd6.slice(1) : usd6) + 5_000n) / 10_000n; return `${neg && c ? "-" : ""}${c / 100n}.${(c % 100n).toString().padStart(2, "0")}`; };

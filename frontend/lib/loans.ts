/** D49 loans, shared by the PWA and the native app: run one loan op through the wallet, preview maths (mirrors backend lend/math.ts), copy. */
import { api, ApiError, type LoanHealth, type LoanOpBody, type Usd6 } from "./api";
import { signAction } from "./sign-action";

export * from "./loan-math";

export type LoanDone = { loanId: string; explorerUrl?: string; usdcDeltaUsd6?: string };
export type LoanPhase = { phase: "building" | "signing" | "sending"; step: number; steps: number };

/** Start an op and sign each lender step (Kamino's first loan has two). The relay already signed each tx; /submit checks it again. */
export async function runLoanOp(body: LoanOpBody, onPhase?: (p: LoanPhase) => void): Promise<LoanDone> {
  onPhase?.({ phase: "building", step: 1, steps: 1 });
  const r = await api.loanOp(body);
  if (r.status === "done" || !r.action) return { loanId: r.loanId! }; // MOCK_CHAIN
  let action = r.action, step = r.step, steps = r.steps;
  for (;;) {
    onPhase?.({ phase: "signing", step, steps });
    const s = await signAction(action);
    onPhase?.({ phase: "sending", step, steps });
    const sub = await api.loanOpSubmit(r.opId, s.signedTx!);
    if (sub.status === "done") return sub;
    ({ action, step, steps } = sub);
  }
}

export const phaseLabel = (p: LoanPhase | null) => !p ? null
  : p.phase === "building" ? "Preparing…"
  : `${p.phase === "signing" ? "Approve in wallet" : "Confirming on Solana"}${p.steps > 1 ? ` (${p.step} of ${p.steps})` : ""}…`;

export const healthLabel: Record<LoanHealth, string> = { safe: "Safe", watch: "Watch", at_risk: "At risk" };
export const bps = (b: number) => `${(b / 100).toFixed(b % 100 ? (b % 10 ? 2 : 1) : 0)}%`;
export const toCents = (usd6: bigint) => (usd6 / 10_000n) * 10_000n;
export const usd6Of = (s: Usd6 | undefined | null) => BigInt(s || "0");

/** Calm copy for loan errors (copy-and-errors.md § Loans). */
export function loanErrorCopy(e: unknown, fmt: (usd6: string) => string): string {
  const code = e instanceof ApiError ? e.code : (e as { code?: string })?.code;
  const d = (e instanceof ApiError ? e.details : undefined) as { reason?: string; maxUsd6?: string; minUsd6?: string; needUsd6?: string } | undefined;
  if (code === "OVER_BORROW_LIMIT") return d?.reason === "withdraw_breaks_limit" ? "Taking that much back would push the loan past its limit. Repay some first."
    : d?.reason === "lender_short" ? `The lender only has ${fmt(d.maxUsd6 ?? "0")} to lend right now.`
    : `That's more than this loan allows right now. The most you can borrow is ${fmt(d?.maxUsd6 ?? "0")}.`;
  if (code === "LENDING_PAUSED") return "The lender has paused borrowing for this stock while the market opens or closes. Try again in a few minutes. Repaying still works.";
  if (d?.reason === "below_min_borrow") return `Borrow at least ${fmt(d.minUsd6 ?? "0")}.`;
  if (d?.reason === "busy") return "Another loan step is still running. Try again when it finishes.";
  if (d?.reason === "more_than_owed") return "That's more than you owe. Tap Pay all instead.";
  if (d?.reason === "one_stock_per_jupiter_loan") return "A Jupiter loan holds one stock. Open a new loan for this one.";
  if (d?.reason === "open_loans") return "Repay your loans first.";
  if (code === "INSUFFICIENT_FREE") return d?.needUsd6 ? `You need ${fmt(d.needUsd6)} USDC on Solana for this. Add funds first.` : "You don't hold enough for this. Lower the amount.";
  if (code === "PRICE_MOVED") return "The account setup cost went up. Check the new amount and try again.";
  if (code === "KEEPER_DISABLED") return "Borrowing is paused on our side for a moment. Try again later.";
  if (code === "NOT_FOUND") return "Nothing to lock here yet.";
  if (code === "FEATURE_OFF") return "Borrowing isn't available for this stock.";
  if (code === "TX_REVERTED" || code === "CHALLENGE_FAILED" || code === "BAD_SIGNATURE") return "Nothing changed. Try again.";
  if (code === "TX_NOT_FOUND") return "Still confirming. Check your loan in a moment before trying again.";
  if (code === "UPSTREAM") return "The lender didn't answer. Nothing changed; try again.";
  return "Something went wrong. Nothing changed; try again.";
}

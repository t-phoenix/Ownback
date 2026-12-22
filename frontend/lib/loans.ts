/** D49 loans, shared by the PWA and the native app: run one loan op through the wallet, preview maths (mirrors backend lend/math.ts), copy. */
import { api, ApiError, type LoanHealth, type LoanHistory, type LoanLender, type LoanOpBody, type LoanStock, type Usd6 } from "./api";
import { signAction } from "./sign-action";

export * from "./loan-math";

export type LoanDone = { loanId: string; explorerUrl?: string; usdcDeltaUsd6?: string };
export type LoanPhase = { phase: "building" | "signing" | "sending"; step: number; steps: number };

/**
 * Start an op and sign each lender step (a Kamino loan: one per new stock, then the borrow). The relay already signed each tx;
 * /submit checks it again. If a later step fails or isn't signed, the error carries `lockedIn`: the loan where the first steps landed.
 */
export async function runLoanOp(body: LoanOpBody, onPhase?: (p: LoanPhase) => void): Promise<LoanDone> {
  onPhase?.({ phase: "building", step: 1, steps: 1 });
  const r = await api.loanOp(body);
  if (r.status === "done" || !r.action) return { loanId: r.loanId! }; // MOCK_CHAIN
  let action = r.action, step = r.step, steps = r.steps, lockedIn: string | undefined;
  for (;;) {
    try {
      onPhase?.({ phase: "signing", step, steps });
      const s = await signAction(action);
      onPhase?.({ phase: "sending", step, steps });
      const sub = await api.loanOpSubmit(r.opId, s.signedTx!);
      if (sub.status === "done") return sub;
      ({ action, step, steps } = sub); lockedIn = sub.loanId;
    } catch (e) {
      lockedIn ??= ((e as ApiError).details as { loanId?: string } | undefined)?.loanId;
      throw lockedIn && e && typeof e === "object" ? Object.assign(e, { lockedIn }) : e;
    }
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
  if (lockedIn(e) && code !== "TX_NOT_FOUND") return "The first part went through, but the rest didn't. What moved is in your loan: open it to carry on.";
  const d = (e instanceof ApiError ? e.details : undefined) as { reason?: string; maxUsd6?: string; minUsd6?: string; needUsd6?: string } | undefined;
  if (code === "OVER_BORROW_LIMIT") return d?.reason === "withdraw_breaks_limit" ? "Taking that much back would push the loan past its limit. Repay some first."
    : d?.reason === "lender_short" ? `The lender only has ${fmt(d.maxUsd6 ?? "0")} to lend right now.`
    : `That's more than this loan allows right now. The most you can borrow is ${fmt(d?.maxUsd6 ?? "0")}.`;
  if (code === "LENDING_PAUSED") return "The lender has paused borrowing for this stock while the market opens or closes. Try again in a few minutes. Repaying still works.";
  if (d?.reason === "below_min_borrow") return `Borrow at least ${fmt(d.minUsd6 ?? "0")}.`;
  if (d?.reason === "busy") return "Another loan step is still running. Try again when it finishes.";
  if (d?.reason === "more_than_owed") return "That's more than you owe. Tap Pay all instead.";
  if (d?.reason === "one_stock_per_jupiter_loan") return "A Jupiter loan holds one stock. Open a new loan for this one.";
  if (d?.reason === "too_many_stocks") return "One Kamino loan holds up to 8 stocks. Take one back first.";
  if (d?.reason === "lender_down") return "The lender isn't answering right now, so we can't read your loan. Your loan is unchanged. Try again in a minute.";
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

/** The loan an op stopped half way in, if its first steps already landed. */
export const lockedIn = (e: unknown) => (e as { lockedIn?: string } | null)?.lockedIn;

/** The lender's own price decides its limits; fall back to the market price. */
export const lenderPrice = (l: LoanLender | undefined, stock: { priceUsd6: Usd6 }) => usd6Of(l?.priceUsd6) || usd6Of(stock.priceUsd6);
export const lenderOf = (s: Pick<LoanStock, "lenders"> | undefined, venue: string) => s?.lenders.find(l => l.venue === venue);
/** The parts a stock brings to a loan at one lender, for `raw` of it (default: all that is free). */
export function partOf(s: LoanStock, l: LoanLender, raw = BigInt(s.freeRaw)) {
  return { valueUsd6: (raw * lenderPrice(l, s)) / 10n ** BigInt(s.decimals), maxLtvBps: l.maxLtvBps, liqLtvBps: l.liqLtvBps };
}
/** Most one Kamino signature run takes (server MAX_AT_ONCE). */
export const MAX_AT_ONCE = 5;
/** The free stocks Kamino takes together, biggest first. */
export const kaminoMix = (stocks: LoanStock[]) => stocks.filter(s => { const l = lenderOf(s, "kamino"); return l && !l.paused && usd6Of(s.freeValueUsd6) >= 10_000n; }).slice(0, MAX_AT_ONCE);

/** One line of loan history: what happened, and what moved. */
export function historyText(h: LoanHistory, fmt: (usd6: string) => string): { title: string; stocks: string } {
  const debt = BigInt(h.debtUsd6), amt = fmt((debt < 0n ? -debt : debt).toString());
  const title = h.partial ? (debt !== 0n ? `Repaid ${amt}, then stopped` : BigInt(h.assets[0]?.qty.startsWith("-") ? -1 : 1) > 0n ? "Locked stock, nothing borrowed" : "Took stock back")
    : { open: debt > 0n ? `Borrowed ${amt}` : "Locked stock", borrow: `Borrowed ${amt} more`, repay: `Repaid ${amt}`, add: "Added stock", withdraw: "Took stock back", close: debt < 0n ? `Repaid ${amt} and closed` : "Closed" }[h.kind];
  return { title, stocks: h.assets.map(a => `${a.qty.replace("-", "")} ${a.token}`).join(" + ") };
}

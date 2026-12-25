/** User-facing copy from copy-and-errors.md. The UI never shows an error code itself. */
import { fmtUsd6 } from "./money";

const errors: Record<string, string> = {
  AUTH_INVALID: "That didn't work. Try signing in again.",
  GEO_BLOCKED: "Ownback isn't available in the US. The shares we buy aren't offered to US persons.",
  RATE_LIMITED: "Slow down a moment, then try again.",
  UPLOAD_TOO_LARGE: "That file is too big. Try a screenshot instead.",
  UNSUPPORTED_MEDIA: "We can read photos, screenshots and voice notes.",
  READ_FAILED: "We couldn't find a total or a product name. Nothing was saved.",
  TX_REVERTED: "Nothing was moved. Try again.",
  CHALLENGE_FAILED: "Nothing was moved. Try again.",
  BAD_SIGNATURE: "That approval didn't go through. Review the prices again.",
  APPROVAL_EXPIRED: "That approval didn't go through. Review the prices again.",
  KEEPER_DISABLED: "Buys are paused while we check something. Your money is safe and you can withdraw any time.",
  NO_READY_JARS: "No jar is ready yet. You can still buy a smaller jar with Buy now anyway.",
  CHAIN_UNSUPPORTED: "We don't support that chain. Use Arc, Solana, Base, Ethereum or Arbitrum.",
  NONCE_USED: "That sign-in link was already used. Try again.",
  NO_SOLANA_RECIPIENT: "Set up your Solana wallet first.",
  INSUFFICIENT_FREE: "Not enough USDC for this amount. Add funds or buy a smaller amount.",
  TX_NOT_FOUND: "Still confirming. Try again in a moment.",
  QUOTE_EXPIRED: "Prices moved. We fetched fresh quotes; review and buy again.",
  ROUTE_CHANGED: "That exchange can't fill this trade any more. Use the best price instead.",
  NOTHING_TO_BUY: "Nothing here can be bought on-chain yet.",
  VALIDATION: "Check the amount and try again. The smallest buy is $0.10.",
  UPSTREAM: "We couldn't load this. Your money isn't affected.",
  DEPOSIT_NOT_READY: "That buy isn't ready to swap yet. Wait a moment and try again.",
  INTERNAL: "Something broke on our side. Your money isn't affected — try again.",
  UNAUTHENTICATED: "That didn't work. Try signing in again.",
  FEATURE_OFF: "This isn't open yet.",
  GMAIL_DISABLED: "Gmail isn't open yet.",
  GMAIL_REVOKED: "Google ended our access. Connect Gmail again.",
  AI_CREDIT_LOW: "Not enough AI credit for this. Nothing was started.",
  JOB_RUNNING: "Something is already being read. Wait for it to finish, or stop it.",
  X_NOT_LINKED: "Connect your X account first.",
  X_ALREADY_USED: "That X account is already used by another Ownback account.",
  REWARD_UNAVAILABLE: "You can't start this one right now.",
  REDEEM_CLOSED: "Redeeming is closed right now. Your points are safe.",
  POINTS_TOO_LOW: "You don't have enough points for that.",
  NOT_FOUND: "We couldn't find that buy. Start again from your jars.",
};

/** Rewards: the server says why in `details.reason` (copy-and-errors.md § Rewards). */
export const rewardReason: Record<string, string> = {
  paused: "This one is paused. Try again later.", ended: "This one has ended.", not_started: "This one hasn't started yet.", full: "All spots are taken.", limit: "You've done this as often as it counts for now.",
  budget: "All the points for this one are given out.", blocked: "Rewards are paused on your account. Email contact@ownback.tech and we'll look.", invite_only: "This one is by invitation.", duplicate: "Someone already sent that link.",
  off: "Redeeming opens soon. Your points are safe.", pool_low: "The rewards pool is being topped up. Your points are safe, try again later.", daily_limit: "That's over today's limit. Try a smaller amount or come back tomorrow.",
  account_new: "New accounts wait a few days before the first redemption.", wallet: "Your wallet doesn't match your sign-in. Sign out, sign in and try again.",
  not_reached: "The minimum wasn't reached in 30 days.", sold_early: "Sold before the time was up.", not_approved: "This wasn't approved.", x_not_yet: "We don't see it on X yet. We keep looking for a few hours.", x_not_done: "We couldn't see it on X. Do it there, then tap Try again. Your X account has to be public.", x_down: "X isn't answering. We keep trying, so there's nothing to do.", x_not_found: "X doesn't show us this one, so a person will check.", no_x_keys: "A person will check this one.", same_receipt: "This looks like a receipt we already have. A person will check.",
};

/** Maps buy_batches.error / buy_entries.error (short codes from the API) to calm copy. */
export function pipelineCopy(raw?: string | null): string {
  if (!raw) return "";
  const s = raw.trim();
  if (/^ROUTE_CHANGED/i.test(s)) return "The exchange you picked can't fill this any more. Tap Retry on that row to buy at the best price.";
  if (/^UPSTREAM:no_route|^UPSTREAM:swap_build/i.test(s)) return "The swap route didn't build. Tap Retry.";
  if (/tx_too_large|overruns Uint8Array/i.test(s)) return "Solana delivery hit a size limit. Tap Retry.";
  if (/^TX_REVERTED|^CHALLENGE_FAILED/i.test(s)) return "Nothing was moved. Tap Retry.";
  if (/^BAD_SIGNATURE/i.test(s)) return "That approval didn't go through. Tap Retry.";
  if (/^TX_NOT_FOUND/i.test(s)) return "Still confirming. Tap Retry in a moment.";
  if (/^KEEPER_DISABLED:relay_low/i.test(s)) return "Ownback's gas wallet is low on SOL. Pay gas with your SOL or Jupiter gasless, then tap Retry.";
  if (/^INSUFFICIENT_FREE:not_enough_sol/i.test(s)) return "Not enough SOL for gas. Add SOL or pick another way to pay gas, then tap Retry.";
  if (/^INSUFFICIENT_FREE:network_fee/i.test(s)) return "Not enough USDC left to cover the gas. Pay gas with SOL, then tap Retry.";
  if (/^VALIDATION:gasless_unavailable/i.test(s)) return "Jupiter gasless isn't available for this buy. Pick another way to pay gas, then tap Retry.";
  if (/^INSUFFICIENT_FREE/i.test(s)) return "Not enough USDC on Solana for this amount. Add funds or buy a smaller amount.";
  if (/^KEEPER_DISABLED/i.test(s)) return "Buys are paused while we check something. Your money is safe.";
  if (/^UPSTREAM/i.test(s)) return "A network step failed. Your money is safe — tap Retry.";
  if (/superseded/i.test(s)) return "This buy was replaced by a later one.";
  // Never show raw codes/JSON to the user.
  if (/^[A-Z_]+(:\S+)?$/.test(s) || s.startsWith("{") || s.includes("0x")) {
    return "Something went wrong. Your money is safe — tap Retry.";
  }
  return s.length > 140 ? "Something went wrong. Your money is safe — tap Retry." : s;
}

export function errorCopy(code: string | undefined, details?: { freeUsd6?: string; shortUsd6?: string; leftUsd6?: string; reason?: string }): string {
  if (code === "OFFLINE") return "You're offline · showing what we had";
  if ((code === "REWARD_UNAVAILABLE" || code === "REDEEM_CLOSED") && details?.reason && rewardReason[details.reason]) return rewardReason[details.reason];
  if (code === "INSUFFICIENT_FREE" && details?.freeUsd6 && details?.shortUsd6) {
    return `You have ${fmtUsd6(details.freeUsd6)} free. Add ${fmtUsd6(details.shortUsd6)} or save ${fmtUsd6(details.freeUsd6)} now and the rest later.`;
  }
  if (code === "LIMIT_REACHED" && details?.leftUsd6) {
    return `You've hit this month's limit. You can still save ${fmtUsd6(details.leftUsd6)} now.`;
  }
  return (code && errors[code]) || "We couldn't load this. Your money isn't affected.";
}

/** Activity titles (copy-and-errors.md § Activity titles); the API sends the kind. */
export const activityTitle: Record<string, string> = {
  buy_done: "Buy done", sell_done: "Sold for USDC", receipt_matched: "Receipt matched", needs_review: "Needs your review", jar_ready: "Jar ready",
  fallback_used: "Not listed, used fallback", limit_warning: "80% of monthly limit used", limit_reached: "Monthly limit reached",
  fees_high: "Fees are high right now", approval_expired: "Buy approval expired", gmail_revoked: "Gmail disconnected",
  rules_changed: "Your rules changed", buy_reminder: "Jars ready", deposit_added: "Funds added", withdraw_sent: "Withdrawal sent",
  gmail_found: "New invoices in Gmail", buy_returned: "Back in its jar", buy_paused: "Buy paused", buy_partial: "Partly bought",
  loan_opened: "Loan opened", loan_borrowed: "Borrowed more", loan_repaid: "Loan repaid", loan_collateral_added: "Collateral added",
  loan_collateral_withdrawn: "Collateral taken back", loan_closed: "Loan closed",
  reward_earned: "Points earned", reward_hold_low: "Top up to keep your reward", reward_hold_reset: "Reward started over", reward_ready: "USDC ready to claim", reward_paid: "Rewards claimed", reward_rejected: "Reward not approved",
};

export const readErrorCopy = "We couldn't find a total or a product name. Nothing was saved.";
/** Purchase.readError → what Couldn't read says. Retryable ones offer "Try again". */
export const readErrorText: Record<string, { text: string; retry: boolean }> = {
  not_a_receipt: { text: "This doesn't look like a receipt or order screen. Nothing was saved.", retry: false },
  og_unavailable: { text: "The private AI on 0G didn't answer. Nothing was saved. Try again in a moment.", retry: true },
  timeout: { text: "Reading took too long. Nothing was saved. Try again.", retry: true },
  no_total: { text: readErrorCopy, retry: false },
  no_product: { text: readErrorCopy, retry: false },
};
export const readTips = ["Flat surface, good light", "Whole receipt in the frame", "Or a screenshot of the order page"];

/** What each Arc buy step does, keyed by the server's call label (backend buy-pipeline arcBridgeCalls). */
const ARC_STEP_WHY: Record<string, string> = {
  "Link your Solana wallet": "One time only. Your vault will only ever send USDC to your own Solana wallet.",
  "Allow the vault to take this amount": "Lets your vault take exactly this buy's amount from your Arc wallet. Nothing more.",
  "Move USDC into your vault": "Moves that USDC from your Arc wallet into your vault.",
  "Send USDC to your Solana wallet (CCTP)": "Circle burns it on Arc and mints the same USDC in your Solana wallet.",
};
export const arcStepWhy = (label: string) => ARC_STEP_WHY[label] ?? "A step of this buy on Arc.";

/** Markets (docs/12-markets.md §8 · frontend/copy-and-errors.md § Markets). */
export const marketCopy = {
  priceUnavailable: "Price unavailable",
  noRoute: "Not tradable right now. There's no route for this amount. Try a smaller amount.",
  notTradable: "Not tradable right now",
  relayOff: "Trading is paused for a moment. Your money hasn't moved.",
  notListed: "We don't list this asset.",
  noHistory: "Not enough trading history yet",
  chartDown: "Longer history is unavailable right now",
  chartDownSub: "1D and 1W still work. Your trades aren't affected.",
  sectionFailed: "This part didn't load",
  minBuy: "The smallest buy is $0.10.",
  enterAmount: "Enter a dollar amount like 25 or 0.50.",
  priceMoved: "The price moved while you were signing. Here's a new quote.",
  cancelled: "Cancelled. Nothing was sent.",
  sellNote: "USDC stays in your Solana wallet for your next trade. You can move it to Arc any time.",
  offline: "You're offline. Prices may be old.",
  thin: "Thin market",
  thinHint: "Thin market. Very little trades in this pool, so this price can be far from the real share price. Your quote shows the real cost before you buy.",
  closedHint: "xStocks trade 24/7 on-chain, so this price can drift from the last US close.",
  legal: "xStocks are tokens issued by Backed that track a share price. They aren't shares and don't carry voting rights. Not available to US persons. Not investment advice.",
  noMatch: (q: string) => `No asset called "${q}". Try the ticker, like AAPL, or the company name.`,
  haveFree: (usd: string) => `You have ${usd} free.`,
  feesOver: (pct: string) => `Fees are ${pct}, over your fee limit.`,
  haveQty: (qty: string, token: string) => `You have ${qty} ${token}.`,
};

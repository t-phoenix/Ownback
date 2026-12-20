/**
 * D50: the three ways to pay Solana gas on a buy, as words and numbers both the web and the app show.
 * Pure; no React. Server numbers in, display lines out.
 */
import type { FeeMode, FeeOptions } from "./api";
import { fmtUsd6 } from "./money";

export const FEE_MODE_KEY = "ob:feeMode";

/** Gas choice made on the buy screen, handed to the buy's progress screen; tapping Buy was the go-ahead to sign with it.
 *  shortcut: memory only, so a reload falls back to picking again on the progress screen; fine until buys outlive a page load. */
export const gasForBatch = new Map<string, FeeMode>();

/** Lamports as SOL, up to 6 decimals, no trailing zeros. */
export function fmtSol(lamports: string | number | bigint | undefined | null): string {
  let n: bigint;
  try { n = BigInt(lamports ?? 0); } catch { n = 0n; }
  const whole = n / 1_000_000_000n;
  const frac = ((n % 1_000_000_000n) / 1_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return `${whole}${frac ? `.${frac}` : ""} SOL`;
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const who = (p: "you" | "jupiter" | "none") => (p === "jupiter" ? "Jupiter" : p === "you" ? "you" : "nobody");

export type FeeModeView = {
  mode: FeeMode;
  title: string;
  /** One line under the title: the headline cost. */
  sub: string;
  available: boolean;
  /** Why it's off, in plain words. */
  off?: string;
  /** Cost breakdown, label → value. */
  lines: [string, string][];
  /** An address the buyer (or anyone) can send SOL to, to turn this option on. */
  fund?: { label: string; address: string };
};

/** Cents, but a real amount under a cent reads "under $0.01", never "$0.00". */
const usdTiny = (u6: bigint | string) => { const n = BigInt(u6); return n > 0n && n < 10_000n ? "under $0.01" : fmtUsd6(n.toString()); };
const rentLine = (l: number | string, usd?: string): string => (BigInt(l) > 0n ? `${fmtSol(l)}${usd ? ` · ${fmtUsd6(usd)}` : ""} (once per stock)` : "Already open: nothing to pay");

/** Every card shows the same rows, in this order: who pays Solana, gas, new token account, what it comes out of, then the card's own extras. */
export function feeModeViews(o: FeeOptions, amounts: Record<string, string> = {}): FeeModeView[] {
  const u = o.usdc, s = o.sol, g = o.gasless;
  const usdc: FeeModeView = {
    mode: "usdc",
    title: "Pay gas in USDC",
    sub: u.charged ? `Up to ${fmtUsd6(u.totalUsd6)}, from this buy's USDC` : "Free: Ownback covers it",
    available: u.available,
    ...(u.available ? {} : { off: u.reason === "relay_low" ? "Ownback's gas wallet is low on SOL right now." : "Ownback's gas wallet isn't set up." }),
    lines: [
      ["Who pays Solana", "Ownback's gas wallet, in SOL"],
      ["Gas (most it can cost)", `${fmtSol(u.gasLamports)}${u.charged ? ` · ${fmtUsd6(u.gasUsd6)}` : ""}`],
      ["New token account", rentLine(u.rentLamports, u.charged ? u.rentUsd6 : undefined)],
      ["Comes out of", u.charged ? "This buy's USDC, repaid in the same transaction" : "Nothing: Ownback absorbs it"],
      ...(u.relay ? [["Gas wallet balance", `${fmtSol(u.relay.balanceLamports)} (needs ${fmtSol(u.relay.minLamports)})`] as [string, string]] : []),
    ],
    ...(u.relay && !u.available ? { fund: { label: "Anyone can top up Ownback's gas wallet. Send SOL only.", address: u.relay.address } } : {}),
  };
  const sol: FeeModeView = {
    mode: "sol",
    title: "Pay gas with your SOL",
    sub: s.available ? `About ${usdTiny(s.needUsd6)} in SOL · you have ${fmtSol(s.balanceLamports)}` : `You have ${fmtSol(s.balanceLamports)}`,
    available: s.available,
    ...(s.available ? {} : { off: `Not enough SOL: you have ${fmtSol(s.balanceLamports)}, you need ${fmtSol(s.needLamports)}.` }),
    lines: [
      ["Who pays Solana", "You, from your Solana wallet"],
      ["Gas (most it can cost)", fmtSol(s.gasLamports)],
      ["New token account", rentLine(s.rentLamports)],
      ["Comes out of", `Your SOL · about ${usdTiny(s.needUsd6)}`],
      ["Must stay in your wallet", `${fmtSol(s.keepLamports)} (Solana's minimum)`],
      ["You need", fmtSol(s.needLamports)],
    ],
    ...(s.available ? {} : { fund: { label: `Send SOL to your Solana wallet ${short(s.address)} to use this.`, address: s.address } }),
  };
  const bad = g.rows.find((r) => !r.ok);
  const fee = g.rows.reduce((t, r) => t + BigInt(r.feeUsd6 ?? 0), 0n);
  const bps = g.rows.find((r) => r.feeBps != null)?.feeBps;
  const pct = bps != null ? `${(bps / 100).toFixed(2)}%` : null;
  const sumL = (k: "signatureLamports" | "priorityLamports" | "rentLamports") => g.rows.reduce((t, r) => t + BigInt(r.gas?.[k] ?? 0), 0n);
  const gasPayer = g.rows.map((r) => r.gas?.signaturePaidBy).find((p) => p && p !== "none") ?? "jupiter";
  const rentPayer = g.rows.map((r) => r.gas?.rentPaidBy).find((p) => p && p !== "none");
  const gasless: FeeModeView = {
    mode: "gasless",
    title: "Jupiter gasless",
    sub: g.available
      ? `Jupiter fee ${pct ? `${pct} · ` : ""}${usdTiny(fee)}; gas comes out of the swap price`
      : g.minUsd6 ? `Minimum ${fmtUsd6(g.minUsd6)} per buy for gasless` : "Not available for this buy",
    available: g.available,
    ...(g.available ? {} : { off: gaslessWhy(bad?.reason, bad?.minUsd6, bad ? amounts[bad.assetId] : undefined) }),
    lines: [
      ["Who pays Solana", gasPayer === "you" ? "You" : "Jupiter's gas payer or a market maker"],
      ["Gas (most it can cost)", sumL("signatureLamports") + sumL("priorityLamports") > 0n ? `${fmtSol(sumL("signatureLamports") + sumL("priorityLamports"))} · paid by ${who(gasPayer)}` : "Covered by Jupiter"],
      ["New token account", sumL("rentLamports") > 0n ? `${fmtSol(sumL("rentLamports"))} · paid by ${who(rentPayer ?? "jupiter")}` : "Already open: nothing to pay"],
      ["Comes out of", `The swap: you get slightly fewer shares${pct ? `, plus Jupiter's ${pct} fee` : ""}`],
      ...(g.rows.length > 1 ? g.rows.map((r) => [r.assetId, r.ok ? "Gasless" : "Not gasless"] as [string, string]) : []),
      ["Limits", "Jupiter decides per buy: it can need a minimum size, can't use an exchange you picked, and Jupiter sends the transaction"],
      ["Ownback fee", "Not charged with gasless"],
    ],
  };
  return [usdc, sol, gasless];
}

function gaslessWhy(reason?: string, minUsd6?: string, amountUsd6?: string): string {
  if (reason === "below_minimum" && minUsd6) return `Jupiter needs at least ${fmtUsd6(minUsd6)} per buy for gasless${amountUsd6 ? `; this one is ${fmtUsd6(amountUsd6)}` : ""}.`;
  if (reason === "picked_exchange") return "Gasless can't keep a swap on the exchange you picked.";
  if (reason === "jupiter_unavailable") return "Couldn't reach Jupiter. Try again in a moment.";
  return "Jupiter has no gasless route for this right now.";
}

/** Copy for an error from building or sending a swap in one of the modes; null = not a fee-mode error. */
export function feeErrorCopy(code?: string, details?: Record<string, unknown>): string | null {
  const reason = details?.reason as string | undefined;
  if (code === "KEEPER_DISABLED" && reason === "relay_low") return "Ownback's gas wallet is low on SOL. Pay gas with your SOL or Jupiter gasless, or top it up.";
  if (code === "INSUFFICIENT_FREE" && details?.where === "sol_gas") return `Not enough SOL for gas. You need ${fmtSol(details.needLamports as string)}.`;
  if (code === "INSUFFICIENT_FREE" && reason === "network_fee") return "Not enough USDC left to cover the gas. Pay gas with SOL, or add USDC.";
  if (code === "VALIDATION" && reason === "gasless_unavailable") {
    if (details?.minUsd6) return `Jupiter needs at least ${fmtUsd6(details.minUsd6 as string)} for gasless. Pick another way to pay gas.`;
    return details?.why === "picked_exchange" ? "Gasless can't keep a swap on the exchange you picked." : "Jupiter has no gasless route right now. Pick another way to pay gas.";
  }
  return null;
}

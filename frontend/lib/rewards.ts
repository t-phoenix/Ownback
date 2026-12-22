/** Rewards display helpers (docs/20). Points and dollars stay bigint; nothing here decides anything. */
import type { RewardCampaign, RewardHold, Rewards } from "./api";
import { fmtUsd6 } from "./money";

export const fmtPts = (p: string | number | bigint | null | undefined) => BigInt(p ?? 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
/** 1,000 points = $1. */
export const ptsToUsd6 = (p: string | number | bigint) => (BigInt(p) * 1000n).toString();

/** Typed points → a redeemable whole number, or why not. */
export function redeemAmount(text: string, have: string, min: string): { points: number } | { problem: string } {
  const t = text.replace(/[,\s]/g, "");
  if (!/^\d{1,9}$/.test(t)) return { problem: "Enter how many points to redeem." };
  const n = BigInt(t);
  if (n < BigInt(min)) return { problem: `The smallest redemption is ${fmtPts(min)} points (${fmtUsd6(ptsToUsd6(min))}).` };
  if (n > BigInt(have)) return { problem: `You have ${fmtPts(have)} points to redeem.` };
  if (n % 10n !== 0n) return { problem: "Use a multiple of 10 points, so it comes to whole cents." };
  return { points: Number(n) };
}

export const holdPct = (h: Pick<RewardHold, "okSeconds" | "needSeconds">) => Math.min(100, Math.floor((h.okSeconds * 100) / h.needSeconds));
const DAY = 86_400;
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
/** "5 of 14 days", then hours on the last day. */
export function holdLeft(h: Pick<RewardHold, "okSeconds" | "needSeconds">): string {
  const left = Math.max(0, h.needSeconds - h.okSeconds);
  return left >= DAY ? `${days(Math.ceil(left / DAY))} left` : `${Math.max(1, Math.ceil(left / 3600))} h left`;
}
export const holdDone = (h: Pick<RewardHold, "okSeconds" | "needSeconds">) => `${Math.floor(h.okSeconds / DAY)} of ${days(Math.round(h.needSeconds / DAY))}`;

/** Read under the minimum once, not confirmed yet: the clock still runs until the second look 30 minutes later. Returns what to add. */
export function dipOf(h: Pick<RewardHold, "state" | "valueUsd6" | "minUsd6">): string | null {
  if (h.state !== "active" || !h.valueUsd6 || !h.minUsd6) return null;
  const add = BigInt(h.minUsd6) - BigInt(h.valueUsd6);
  return add > 0n ? add.toString() : null;
}

const PER = { once: "", day: "a day", week: "a week", month: "a month" };
/** "Once", "Up to 5 a week". */
export const limitText = (l: RewardCampaign["limit"]) => (l.per === "once" ? (l.max === 1 ? "Once" : `Up to ${l.max} times`) : `Up to ${l.max} ${PER[l.per]}`);

/** What the campaign card offers right now. */
export type Todo = "start" | "follow" | "recheck" | "steps" | "link" | "connect" | "auto" | "none";
export function todoOf(c: RewardCampaign, hasX: boolean): Todo {
  if (c.status !== "live") return "none";
  if (c.kind === "x_connect") return hasX ? "none" : "connect";
  if (c.kind === "x_engage") return c.steps?.every(s => s.state && s.state !== "rejected") ? "none" : hasX ? "steps" : "connect";
  if (c.kind === "x_follow" && c.mine?.state === "pending") return "recheck";
  if (c.limit.used >= c.limit.max) return "none";
  if (c.kind === "x_follow") return hasX ? "follow" : "connect";
  if (c.kind === "hold") return c.holds.length ? "none" : "start";
  if (c.kind === "link_review") return "link";
  return "auto";
}

/** An X task we're still looking for: the page looks again by itself. */
export const waitingOnX = (d: Pick<Rewards, "campaigns">) => d.campaigns.some(c => (c.kind === "x_follow" && c.mine?.state === "pending") || c.steps?.some(s => s.state === "pending"));
/** Running on an easier goal than the campaign has now (docs/20 § Editing a goal). */
export const keptGoal = (c: Pick<RewardCampaign, "minUsd6" | "days">, h: Pick<RewardHold, "minUsd6" | "needSeconds">) =>
  (!!h.minUsd6 && !!c.minUsd6 && BigInt(h.minUsd6) < BigInt(c.minUsd6)) || (!!c.days && h.needSeconds < c.days * DAY);

/** What Home shows: the kept-money goal that most needs a look (money to add first, then nearest its finish), and the first thing left to earn. */
export function homeRewards(d: Pick<Rewards, "campaigns" | "x">) {
  const holds = d.campaigns.filter(c => c.kind === "hold").flatMap(c => c.holds.map(h => ({ c, h, add: dipOf(h) ?? (h.state === "below" || h.state === "waiting" ? h.addUsd6 ?? null : null) })));
  holds.sort((a, b) => Number(!!b.add) - Number(!!a.add) || holdPct(b.h) - holdPct(a.h));
  const open = d.campaigns.filter(c => c.kind !== "referral" && !["none", "recheck"].includes(todoOf(c, !!d.x)));
  return { goal: holds[0], next: open[0], more: Math.max(0, open.length - 1), invite: d.campaigns.find(c => c.kind === "referral" && c.status === "live") };
}

/* An invite link (/r/CODE) is remembered until the first sign-in. */
const REF = "ob:ref";
export function saveRef(code: string) { try { if (/^[A-Za-z0-9]{4,16}$/.test(code)) localStorage.setItem(REF, code); } catch { /* storage blocked */ } }
export function savedRef(): string | undefined { try { return localStorage.getItem(REF) ?? undefined; } catch { return undefined; } }
export function clearRef() { try { localStorage.removeItem(REF); } catch { /* storage blocked */ } }

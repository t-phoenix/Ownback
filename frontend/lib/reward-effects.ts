/**
 * What each admin action does to people already in a campaign and to new ones (docs/20 § What an edit does).
 * Text only. backend/test/rewards-edits.test.ts proves the behaviour these sentences describe: change both together.
 */
import type { AdminCampaign, AdminCampaignInput, AdminRewardSettings, RewardKind } from "./api";
import { fmtUsd6 } from "./money";
import { fmtPts, ptsToUsd6 } from "./rewards";

export type Effect = { who: string; text: string; warn?: boolean };
export type Caution = { title: string; rows: Effect[]; label: string; danger?: boolean };

const TIMED: RewardKind[] = ["hold", "buy_keep", "referral"];
/** These pay without a tap, from what people do in the app. */
const AUTO: Partial<Record<RewardKind, string>> = { receipt_add: "receipts", buy_keep: "buys", referral: "invited friends", x_connect: "connected X accounts" };
const onX = (k: RewardKind) => k === "x_follow" || k === "x_engage";
export const oncePerPost = (k: RewardKind) => onX(k) || k === "x_connect";
const people = (n: number) => `${fmtPts(n)} ${n === 1 ? "person" : "people"}`;
const day = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

const inIt = (c: AdminCampaign): Effect => ({
  who: c.running ? `${people(c.running)} in progress` : "In progress now",
  text: !c.running ? "Nobody." : TIMED.includes(c.kind) ? "Their days keep counting, and they get paid when they finish." : onX(c.kind) ? "Checks that started still finish and pay." : "What they sent still waits for your review and can still be paid.",
});
const earned: Effect = { who: "Points already given", text: "Stay with the people who earned them." };
const since = (c: AdminCampaign) => c.kind === "x_connect" ? "Everyone with a connected X account gets the points, whenever they connected." : `All ${AUTO[c.kind]} since ${day(c.startsAt)} count${c.kind === "buy_keep" ? ", also ones already kept long enough" : ""}.`;

/** Most this campaign can still cost, when its limits say so. */
export function worstCase(c: Pick<AdminCampaign, "kind" | "points" | "params" | "maxPoints" | "maxUsers" | "per" | "perUser" | "tierBonus" | "pointsOut">): string | null {
  const each = c.kind === "x_engage" ? Object.values((c.params.actions ?? {}) as Record<string, number>).reduce((s, n) => s + n, 0) : c.points;
  const byPeople = c.maxUsers && (c.per === "once" || oncePerPost(c.kind)) && !c.tierBonus && c.kind !== "referral" ? BigInt(each) * BigInt(c.maxUsers) * BigInt(oncePerPost(c.kind) ? 1 : c.perUser) : null;
  const byBudget = c.maxPoints ? BigInt(c.maxPoints) : null;
  const top = byPeople !== null && byBudget !== null ? (byPeople < byBudget ? byPeople : byBudget) : byPeople ?? byBudget;
  return top === null ? null : `At most ${fmtPts(top)} points (${fmtUsd6(ptsToUsd6(top))}) in total.`;
}
const cost = (c: AdminCampaign): Effect => { const w = worstCase(c); return { who: "Cost", text: w ?? "No total limit is set. Edit it to add “Most people” or “Most points in total”.", warn: !w }; };

export function statusCaution(c: AdminCampaign, to: "live" | "paused" | "ended"): Caution {
  const auto = AUTO[c.kind];
  if (to === "paused") return { title: `Pause “${c.title}”?`, label: "Pause", rows: [
    inIt(c), { who: "New people", text: "See it as Paused and can't start." }, earned,
    ...(auto ? [{ who: "When you resume", text: `${since(c)} That includes the pause. To leave the pause out, move the start date before you resume.`, warn: true }] : []),
    { who: "Undo", text: "Resume at any time." },
  ] };
  if (to === "ended") return { title: `End “${c.title}”?`, label: "End campaign", danger: true, rows: [
    inIt(c), { who: "Everyone else", text: "It leaves their Rewards page. Nobody new can start." }, earned,
    { who: "Undo", text: "You can go live again later. Its limits keep counting from where they were." },
  ] };
  const first = c.status === "draft";
  return { title: `${first ? "Go live with" : c.status === "paused" ? "Resume" : "Go live again with"} “${c.title}”?`, label: c.status === "paused" ? "Resume" : "Go live", rows: [
    { who: "Who sees it", text: c.hidden ? "Nobody new: it's hidden. Tap Show as well." : c.inviteOnly ? "Only people you invited." : "Everyone, right away.", warn: c.hidden },
    ...(first ? [] : [inIt(c)]),
    ...(auto ? [{ who: "Counts from", text: first ? c.kind === "x_connect" ? since(c) : new Date(c.startsAt) > new Date() ? `${day(c.startsAt)}.` : `Now. Earlier ${auto} don't count.` : since(c), warn: !first }] : []),
    cost(c),
  ] };
}

export function hideCaution(c: AdminCampaign): Caution {
  const auto = AUTO[c.kind];
  if (c.hidden) return { title: `Show “${c.title}”?`, label: "Show", rows: [{ who: "Who sees it", text: c.status !== "live" ? `Its status is ${c.status}, so nobody can start it yet.` : c.inviteOnly ? "Only people you invited." : "Everyone, right away." }, inIt(c)] };
  return { title: `Hide “${c.title}”?`, label: "Hide", rows: [
    { who: c.running ? `${people(c.running)} in progress` : "In progress now", text: c.running ? "Still see it and still get paid." : "Nobody." },
    { who: "Everyone else", text: "Doesn't see it any more." },
    ...(auto && c.status === "live" ? [{ who: "Points", text: `Hiding doesn't stop them: new ${auto} still earn. Pause it to stop that.`, warn: true }] : []),
    earned, { who: "Undo", text: "Show it again at any time." },
  ] };
}

/** One row per thing the edit really changes. Empty when nothing changed. */
export function editEffects(c: AdminCampaign, next: Partial<AdminCampaignInput>, now = new Date()): Effect[] {
  const n = { ...c, ...next }, out: Effect[] = [];
  const p = c.params as { handle?: string; postUrl?: string; minUsd6?: string; days?: number; actions?: Record<string, number> }, q = n.params as typeof p;
  const auto = AUTO[c.kind], live = c.running ? `${people(c.running)} in progress` : "anyone in progress";
  const who = live[0]!.toUpperCase() + live.slice(1);
  const add = (w: string, text: string, warn = false) => out.push({ who: w, text, ...(warn ? { warn } : {}) });

  if (n.title !== c.title || n.body !== c.body || n.sort !== c.sort) add("Text and order", "Change for everyone right away. No points change.");
  if (c.kind === "x_engage") {
    if (q.postUrl !== p.postUrl) add("New post", `Someone who earned for the old post can't earn for the same action again here. For a second post, make a new campaign. ${c.running ? `${who}: still checked on the old post.` : ""}`.trim(), true);
    for (const a of ["like", "repost", "reply"]) {
      const from = p.actions?.[a] ?? 0, to = q.actions?.[a] ?? 0;
      if (from !== to) add(`Points for a ${a === "reply" ? "comment" : a}`, `${fmtPts(from)} → ${fmtPts(to)}${to ? "" : " (not offered)"}. New ones only: claims already sent keep ${fmtPts(from)}.`);
    }
  } else if (n.points !== c.points) add("Points", `${fmtPts(c.points)} → ${fmtPts(n.points)}. ${who[0]!.toUpperCase() + who.slice(1)} ${c.running === 1 ? "keeps" : "keep"} the points they started with. Points already given don't change. ${auto ? `New ${auto} get the new number.` : "People who start after you save get the new number."}`);
  if (c.kind === "x_follow" && q.handle?.toLowerCase() !== p.handle?.toLowerCase()) add("Another X page", `${who}: now checked against @${q.handle}, so they may be refused until they follow it. People who already earned aren't asked again.`, true);
  if (TIMED.includes(c.kind)) {
    const min = BigInt(q.minUsd6 ?? 0) - BigInt(p.minUsd6 ?? 0), days = (q.days ?? 0) - (p.days ?? 0);
    if (min !== 0n) {
      const change = `${fmtUsd6(p.minUsd6)} → ${fmtUsd6(q.minUsd6)}. `;
      if (c.kind === "buy_keep") add("Smallest buy", min < 0n ? `${change}Past buys of this size since ${day(n.startsAt)} count too, and old ones may pay at once.` : `${change}Buys that already count stay. Smaller new ones don't count.`, min < 0n);
      else if (min < 0n) add("Lower amount", `${change}Reaches ${live} at once, and can't be taken back for them.`, true);
      else add("Higher amount", `${change}Only for people who start later. ${who}: keep ${fmtUsd6(p.minUsd6)}.`);
    }
    if (days < 0) add("Fewer days", `${p.days} → ${q.days}. Reaches ${live} at once, so some may be paid right away. Can't be taken back for them.`, true);
    if (days > 0) add("More days", `${p.days} → ${q.days}. Only for people who start later. ${who}: keep ${p.days}.`);
  }
  const missed = auto ? ` ${auto[0]!.toUpperCase()}${auto.slice(1)} refused while it was full don't count later.` : "";
  if (n.maxUsers !== c.maxUsers) add("Most people", n.maxUsers === null ? `No limit any more.${missed}` : n.maxUsers <= c.users ? `${people(c.users)} already took a spot, so new people see Full. Nobody is removed.` : `${people(n.maxUsers - c.users)} more can join.${missed}`, n.maxUsers === null);
  if (n.maxPoints !== c.maxPoints) add("Most points in total", n.maxPoints === null ? `No limit any more.${missed}` : BigInt(n.maxPoints) <= BigInt(c.pointsOut) ? `${fmtPts(c.pointsOut)} are already given or waiting, so nobody new can earn. Those still pay.` : `${fmtPts(BigInt(n.maxPoints) - BigInt(c.pointsOut))} left to give.${missed}`, n.maxPoints === null);
  if (n.perUser !== c.perUser || n.per !== c.per) add("Times per person", "What each person already did counts towards the new limit. Nobody loses points.");
  if (n.startsAt.slice(0, 16) !== c.startsAt.slice(0, 16)) {
    if (new Date(n.startsAt) > now) add("Start date", `Shows as Coming soon until ${day(n.startsAt)}. Nobody can start before that. ${who}: carry on.`);
    else if (auto && c.kind !== "x_connect") add("Start date", n.startsAt < c.startsAt ? `Also pays for ${auto} since ${day(n.startsAt)} that nobody was paid for yet.` : `${auto[0]!.toUpperCase()}${auto.slice(1)} before ${day(n.startsAt)} that weren't counted yet won't be. Points already given stay.`, n.startsAt < c.startsAt);
    else add("Start date", "No effect on anyone: it's already in the past.");
  }
  if (n.endsAt?.slice(0, 16) !== c.endsAt?.slice(0, 16)) add("End date", n.endsAt === null ? "Runs until you end it." : new Date(n.endsAt) <= now ? `Already passed, so it ends when you save. ${who}: still finish and get paid.` : `Nobody new can start after ${day(n.endsAt)}. People in progress then still finish and get paid.`, n.endsAt !== null && new Date(n.endsAt) <= now);
  if (n.tierBonus !== c.tierBonus) add("Tier bonus", `${n.tierBonus ? "People with a tier earn more" : "Everyone earns the same"} from now on. Claims already made don't change.`);
  if (n.inviteOnly !== c.inviteOnly) add("Invite only", n.inviteOnly ? `Only invited people see it. ${people(c.users)} who already took part still see it, but can't start again without an invite.` : "Everyone can see it and join.", !n.inviteOnly);
  if (c.status === "draft" && out.length) return [{ who: "Nobody is affected", text: "It's a draft. People see it when you go live." }];
  if (c.status === "ended" && out.length) out.unshift({ who: "It has ended", text: "Only people still in progress are affected until you go live again." });
  return out;
}

export function settingsEffects(s: AdminRewardSettings, n: AdminRewardSettings): Effect[] {
  const out: Effect[] = [];
  const add = (who: string, text: string, warn = false) => out.push({ who, text, ...(warn ? { warn } : {}) });
  const usd = (k: "autoApproveUsd6" | "userDailyUsd6" | "totalDailyUsd6" | "poolWarnUsd6") => (s[k] === n[k] ? null : `${fmtUsd6(s[k])} → ${fmtUsd6(n[k])}. `);
  if (n.minRedeemPoints !== s.minRedeemPoints) add("Smallest redemption", `${fmtPts(s.minRedeemPoints)} → ${fmtPts(n.minRedeemPoints)} points, for the next redemption. Ones already made don't change.`);
  let t = usd("autoApproveUsd6");
  if (t) add("Approve by itself", n.autoApproveUsd6 === "0" ? `${t}You approve every new one.` : `${t}New redemptions up to this are paid without anyone looking. Ones already in Review stay there.`, BigInt(n.autoApproveUsd6) > BigInt(s.autoApproveUsd6));
  if ((t = usd("userDailyUsd6"))) add("One person a day", `${t}Counts what they redeemed in the last 24 hours. Redemptions already made still pay.`);
  if ((t = usd("totalDailyUsd6"))) add("Everyone a day", `${t}Once it's reached, everyone waits. Redemptions already made still pay.`);
  if ((t = usd("poolWarnUsd6"))) add("Pool warning", `${t}Only changes when you are warned.`);
  if (n.minAccountAgeDays !== s.minAccountAgeDays) add("Account age", `${s.minAccountAgeDays} → ${n.minAccountAgeDays} days, for the next redemption. Points can be earned from day one.`);
  if (n.checksPerDay !== s.checksPerDay) add("Balance checks", `${s.checksPerDay} → ${n.checksPerDay} a day, for everyone keeping money. ${n.checksPerDay > s.checksPerDay ? "Short dips are seen more often, and the database runs more." : "Short dips are seen less often."}`);
  if (n.graceHours !== s.graceHours) add("Hours to top up", `${s.graceHours} → ${n.graceHours}, also for people below the minimum right now.${n.graceHours < s.graceHours ? " Some may lose their days at the next check." : ""}`, n.graceHours < s.graceHours);
  if (JSON.stringify(n.tiers) !== JSON.stringify(s.tiers)) add("Tiers", "Everyone's tier is worked out again at once, up or down. Points already earned don't change.", true);
  return out;
}

export const redeemSwitch = (open: boolean): Caution => open
  ? { title: "Close redeeming?", label: "Close redeeming", danger: true, rows: [{ who: "Points", text: "Everyone keeps them and keeps earning." }, { who: "Approved, not claimed", text: "Can't be claimed until you open it again. The amount stays theirs." }, { who: "On their way", text: "Payments already being sent still arrive." }] }
  : { title: "Open redeeming?", label: "Open redeeming", rows: [{ who: "Everyone", text: "Can turn points into real USDC from the pool, inside the limits below." }, { who: "Approved earlier", text: "Can be claimed again at once." }, { who: "Can't be undone", text: "USDC that was claimed doesn't come back.", warn: true }] };

export const blockCaution = (blocked: boolean, name: string): Caution => blocked
  ? { title: `Unblock ${name}?`, label: "Unblock", rows: [{ who: "This person", text: "Can start tasks, redeem and claim again. Goals that finished while blocked are paid at the next check." }, { who: "Meanwhile", text: "Receipts, buys and friends from the time they were blocked count too.", warn: true }] }
  : { title: `Block ${name} from rewards?`, label: "Block", danger: true, rows: [{ who: "This person", text: "Can't start tasks, redeem or claim. They keep their points and the rest of Ownback works as usual." }, { who: "Goals in progress", text: "Keep counting, but aren't paid while blocked." }, { who: "On its way", text: "A payment already being sent still arrives." }, { who: "Undo", text: "Unblock at any time." }] };

export const adjustEffect = (n: number, balance: string): Effect | null => {
  if (!n) return null;
  const after = BigInt(balance) + BigInt(n);
  return { who: `${fmtPts(balance)} → ${after < 0n ? "−" : ""}${fmtPts(after < 0n ? -after : after)} points`, text: `${n > 0 ? "They can redeem these like any others, and Activity tells them." : after < 0n ? "Their balance goes below zero, so the next points they earn fill that first." : "Points they already redeemed aren't touched."} The entry stays in their history for good; fix a mistake with a second one.`, warn: n < 0 };
};

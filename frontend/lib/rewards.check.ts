// Self-check for the Rewards page helpers. Run: npx tsx lib/rewards.check.ts
import assert from "node:assert/strict";
import type { RewardCampaign } from "./api";
import { dipOf, fmtPts, holdDone, holdLeft, holdPct, homeRewards, limitText, keptGoal, ptsToUsd6, redeemAmount, todoOf, waitingOnX } from "./rewards";

assert.equal(fmtPts("1234567"), "1,234,567");
assert.equal(ptsToUsd6("1000"), "1000000");
assert.deepEqual(redeemAmount("1,250", "2500", "1000"), { points: 1250 });
for (const [t, re] of [["", /Enter/], ["-5", /Enter/], ["1e4", /Enter/], ["990", /smallest/], ["2510", /You have 2,500/], ["1005", /multiple of 10/]] as const) {
  const r = redeemAmount(t, "2500", "1000");
  assert.ok("problem" in r && re.test(r.problem), t);
}
const h = { okSeconds: 5.5 * 86_400, needSeconds: 14 * 86_400 };
assert.deepEqual([holdPct(h), holdLeft(h), holdDone(h)], [39, "9 days left", "5 of 14 days"]);
assert.equal(holdLeft({ okSeconds: 14 * 86_400 - 60, needSeconds: 14 * 86_400 }), "1 h left");
assert.equal(holdPct({ okSeconds: 14 * 86_400 - 60, needSeconds: 14 * 86_400 }), 99); // never 100 before the points are in
assert.equal(dipOf({ state: "active", valueUsd6: "8250000", minUsd6: "10000000" }), "1750000");
assert.equal(dipOf({ state: "active", valueUsd6: "10000000", minUsd6: "10000000" }), null);
assert.equal(dipOf({ state: "below", valueUsd6: "1", minUsd6: "2" }), null);
const c = (o: Partial<RewardCampaign>): RewardCampaign => ({ id: "1", kind: "hold", title: "", body: "", points: "1", status: "live", tierBonus: false, inviteOnly: false, limit: { max: 1, per: "once", used: 0 }, holds: [], doneCount: 0, ...o });
assert.equal(todoOf(c({}), false), "start");
assert.equal(todoOf(c({ status: "paused" }), true), "none");
assert.equal(todoOf(c({ kind: "x_follow" }), false), "connect");
assert.equal(todoOf(c({ kind: "x_follow", limit: { max: 1, per: "once", used: 1 } }), true), "none");
assert.equal(todoOf(c({ kind: "x_engage", steps: [{ action: "like", points: "5", state: "approved" }, { action: "reply", points: "5" }] }), true), "steps");
const follow = (state: "pending" | "rejected" | "review") => c({ kind: "x_follow", mine: { state }, limit: { max: 1, per: "once", used: state === "rejected" ? 0 : 1 } });
assert.deepEqual((["pending", "rejected", "review"] as const).map(s => todoOf(follow(s), true)), ["recheck", "follow", "none"]);
assert.deepEqual([waitingOnX({ campaigns: [follow("pending")] }), waitingOnX({ campaigns: [follow("review"), c({})] })], [true, false]);
assert.deepEqual([keptGoal({ minUsd6: "100", days: 14 }, { minUsd6: "10", needSeconds: 14 * 86_400 }), keptGoal({ minUsd6: "10", days: 14 }, { minUsd6: "10", needSeconds: 14 * 86_400 })], [true, false]);
assert.equal(limitText({ max: 5, per: "week", used: 0 }), "Up to 5 a week");
const hold = (o: object) => ({ claimId: "x", state: "active", okSeconds: 50, needSeconds: 100, minUsd6: "10", valueUsd6: "10", ...o }) as RewardCampaign["holds"][number];
const far = c({ id: "far", holds: [hold({ okSeconds: 90 })] }), low = c({ id: "low", holds: [hold({ state: "below", valueUsd6: "8", addUsd6: "2" })] });
const hr = homeRewards({ x: null, campaigns: [far, low, c({ id: "off", status: "paused" }), c({ id: "x", kind: "x_connect" }), c({ id: "r", kind: "receipt_add" }), c({ id: "ref", kind: "referral" })] });
assert.deepEqual([hr.goal?.c.id, hr.goal?.add, hr.next?.id, hr.more, hr.invite?.id], ["low", "2", "x", 1, "ref"]);
assert.deepEqual(homeRewards({ x: null, campaigns: [] }), { goal: undefined, next: undefined, more: 0, invite: undefined });
console.log("rewards ok");

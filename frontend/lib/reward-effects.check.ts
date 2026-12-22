// Self-check for the admin cautions. Run: npx tsx lib/reward-effects.check.ts
import assert from "node:assert/strict";
import { adjustEffect, editEffects, hideCaution, statusCaution, worstCase } from "./reward-effects";
import type { AdminCampaign } from "./api";

const c = { id: "1", kind: "hold", title: "Keep", body: "", status: "live", hidden: false, points: 1000, maxUsers: 100, maxPoints: null, perUser: 1, per: "once", inviteOnly: false, tierBonus: false, params: { minUsd6: "10000000", days: 14 }, startsAt: "2026-12-01T00:00:00.000Z", endsAt: null, sort: 1, users: 5, done: 2, running: 3, pointsOut: "5000" } as AdminCampaign;
const now = new Date("2026-12-23T00:00:00Z");
const edit = (n: object, from = c) => editEffects(from, n, now);

assert.deepEqual(edit({}), []);
assert.deepEqual(edit({ startsAt: "2026-12-01T00:00:00.000Z", params: { minUsd6: "10000000", days: 14 } }), []); // saving the form untouched
assert.match(edit({ points: 300 })[0].text, /1,000 → 300.*3 people in progress keep the points/i);
assert.ok(edit({ params: { minUsd6: "5000000", days: 14 } })[0].warn);
assert.match(edit({ params: { minUsd6: "20000000", days: 14 } })[0].text, /Only for people who start later/);
assert.match(edit({ maxUsers: 5 })[0].text, /Nobody is removed/);
assert.match(edit({ maxUsers: 8 })[0].text, /^3 people more can join/);
assert.ok(edit({ endsAt: "2026-12-22T00:00:00.000Z" })[0].warn);
const r = { ...c, kind: "receipt_add", params: {} } as AdminCampaign;
assert.match(edit({ startsAt: "2026-11-01T00:00:00.000Z" }, r)[0].text, /Also pays for receipts/);
assert.equal(edit({ points: 1 }, { ...c, status: "draft" })[0].who, "Nobody is affected");
assert.ok(hideCaution(r).rows.some(x => x.warn && /still earn/.test(x.text)));
assert.ok(!hideCaution(c).rows.some(x => x.warn));
assert.ok(statusCaution(r, "paused").rows.some(x => x.warn));
assert.equal(worstCase(c), "At most 100,000 points ($100.00) in total.");
assert.equal(worstCase({ ...c, maxPoints: 20_000 }), "At most 20,000 points ($20.00) in total.");
assert.equal(worstCase({ ...c, per: "week" }), null);
assert.match(adjustEffect(-300, "100")!.who, /100 → −200/);
console.log("reward-effects ok");

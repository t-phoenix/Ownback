// Self-check for Activity grouping. Run: npx tsx lib/activity.check.ts
import assert from "node:assert/strict";
import { byDay, chipsOf } from "./activity";
import type { ActivityItem } from "./api";

const now = new Date(2026, 11, 21, 9, 0);
const it = (id: string, d: Date, category: ActivityItem["category"] = "buy") => ({ id, at: d.toISOString(), category }) as ActivityItem;
const items = [it("old", new Date(2026, 10, 7, 8)), it("yday", new Date(2026, 11, 20, 23, 59)), it("today1", new Date(2026, 11, 21, 0, 1)), it("today2", new Date(2026, 11, 21, 8), "rules")];
const g = byDay(items, now);
assert.deepEqual(g.map(x => x.items.map(i => i.id)), [["today2", "today1"], ["yday"], ["old"]]);
assert.deepEqual(g.slice(0, 2).map(x => x.label), ["Today", "Yesterday"]);
assert.match(g[2].label, /7/);
assert.deepEqual(chipsOf(items), ["buy", "rules"]);
console.log("activity ok");

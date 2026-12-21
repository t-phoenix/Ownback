// Self-check for the Back stack rules. Run: npx tsx lib/nav.check.ts
import assert from "node:assert/strict";
import { replaces } from "./nav";

assert.ok(replaces("/add/reading", "/add/abc"));
assert.ok(replaces("/add/abc", "/add/abc/saved"));
assert.ok(replaces("/buy/review?asset=co:apple", "/buy/batch1"));
assert.ok(replaces("/sell/review/co:apple", "/sell/s1"));
assert.ok(replaces("/onboarding/rules", "/"));
// ordinary moves keep the screen they came from
assert.ok(!replaces("/settings", "/send"));
assert.ok(!replaces("/holdings/co:apple", "/send?asset=co:apple"));
assert.ok(!replaces("/markets/co:apple?trade=buy", "/buy/b1"));
assert.ok(!replaces("/receipts", "/add/abc"));
assert.ok(!replaces("/add", "/add/type"));
console.log("nav ok");

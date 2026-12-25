/** Run: npx tsx lib/periods.check.ts */
import assert from "node:assert/strict";
import { csvOf, plainUsd, rangeOf } from "./periods";
const jan = new Date(2026, 0, 31);
assert.deepEqual(rangeOf("month", jan), { from: "2026-01-01", to: "2026-01-31" });
assert.deepEqual(rangeOf("last", jan), { from: "2025-12-01", to: "2025-12-31" });
assert.deepEqual(rangeOf("last", new Date(2028, 2, 31)), { from: "2028-02-01", to: "2028-02-29" });
assert.deepEqual(rangeOf("quarter", jan), { from: "2025-11-01", to: "2026-01-31" });
assert.equal(csvOf([["a", 'say "hi"', "=HYPERLINK(1)", undefined]]), `"a","say ""hi""","'=HYPERLINK(1)",""`);
assert.deepEqual(["15000000", "-20000000", "4999", "-4999"].map(plainUsd), ["15.00", "-20.00", "0.00", "0.00"]);
console.log("periods ok");

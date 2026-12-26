import assert from "node:assert/strict";
import type { PendingPurchase } from "./api";
import { jarTotals } from "./pending-jars";

const a = (assetId: string, amountUsd6: string, selected = true) => ({ assetId, name: assetId, amountUsd6, selected });
const p = (...allocations: ReturnType<typeof a>[]) => ({ allocations }) as unknown as PendingPurchase;
assert.deepEqual(jarTotals([p(a("x", "100"), a("y", "500")), p(a("x", "900"), a("z", "50", false), a("w", "0"))]).map(t => [t.assetId, t.usd6, t.from]), [["x", 1000n, 2], ["y", 500n, 1]]);
assert.deepEqual(jarTotals([]), []);
console.log("pending jars ok");

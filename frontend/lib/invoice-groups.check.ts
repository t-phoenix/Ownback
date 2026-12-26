import assert from "node:assert/strict";
import type { InvoiceRow } from "./api";
import { canFill, groupRows } from "./invoice-groups";

const r = (messageId: string, shop: string, date: string, from = "a.com") => ({ messageId, shop, date, from, summary: "", docType: "order", state: "found" }) as InvoiceRow;
const rows = [r("1", "Acme", "2026-12-03"), r("2", "Bolt", "2026-12-02"), r("3", "Bolt", "2026-11-30"), r("4", "Acme", "2026-11-01", "b.com")];
assert.deepEqual(groupRows(rows, "sender").map(g => [g.name, g.rows.map(i => i.messageId)]), [["Bolt", ["2", "3"]], ["Acme", ["1"]], ["Acme", ["4"]]]);
assert.deepEqual(groupRows(rows, "date").map(g => g.rows.map(i => i.messageId)), [["1", "2"], ["3", "4"]]);
assert.deepEqual(groupRows([], "sender"), []);
// One brand under several names or domains is one group, with one total.
const m = (id: string, amount: string, currency: string, more = {}) => ({ ...r(id, "Swiggy", "2026-12-03", id), brand: "swiggy", local: { amount, currency }, ...more }) as InvoiceRow;
assert.deepEqual(groupRows([m("1", "249.50", "INR"), m("2", "100", "INR"), m("3", "50", "INR", { docType: "refund" }), m("4", "249.50", "INR", { duplicateOf: "1" })], "sender").map(g => g.total), [{ amount: "349.50", currency: "INR" }]);
assert.equal(groupRows([m("1", "1", "INR"), m("2", "1", "USD")], "sender")[0].total, undefined);
const ok = { ...r("1", "Swiggy", "2026-12-03"), state: "read", items: 4 } as InvoiceRow;
assert.equal(canFill(ok), true);
for (const bad of [{ state: "check" }, { docType: "refund" }, { purchaseId: "x" }, { duplicateOf: "x" }, { category: "private" }, { items: 0 }]) assert.equal(canFill({ ...ok, ...bad } as InvoiceRow), false);
console.log("invoice groups ok");

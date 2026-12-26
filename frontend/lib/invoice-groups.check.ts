import assert from "node:assert/strict";
import type { InvoiceRow } from "./api";
import { groupRows } from "./invoice-groups";

const r = (messageId: string, shop: string, date: string, from = "a.com") => ({ messageId, shop, date, from, summary: "", docType: "order", state: "found" }) as InvoiceRow;
const rows = [r("1", "Acme", "2026-12-03"), r("2", "Bolt", "2026-12-02"), r("3", "Bolt", "2026-11-30"), r("4", "Acme", "2026-11-01", "b.com")];
assert.deepEqual(groupRows(rows, "sender").map(g => [g.name, g.rows.map(i => i.messageId)]), [["Bolt", ["2", "3"]], ["Acme", ["1"]], ["Acme", ["4"]]]);
assert.deepEqual(groupRows(rows, "date").map(g => g.rows.map(i => i.messageId)), [["1", "2"], ["3", "4"]]);
assert.deepEqual(groupRows([], "sender"), []);
console.log("invoice groups ok");

/** Self-check: `npx tsx lib/loan-math.check.ts`. Combined-loan preview, totals, and what a history line says. */
import assert from "node:assert/strict";
import { afterAdding, loanTotals } from "./loan-math";
import { historyText } from "./loans";
import type { LoanHistory } from "./api";

const nv = { valueUsd6: 100_000_000n, maxLtvBps: 5500, liqLtvBps: 6500 }, spy = { valueUsd6: 100_000_000n, maxLtvBps: 7500, liqLtvBps: 8500 };
const two = afterAdding(undefined, [nv, spy]);
assert.equal(two.roomUsd6, 54_500_000n + 74_500_000n); // each stock at its own limit, less the 0.5% buffer
assert.equal(two.liqLtvBps, 7500);
const loan = { collateralUsd6: "100000000", owedUsd6: "20000000", borrowLimitUsd6: "54500000", maxLtvBps: 5500, liqLtvBps: 6500 };
assert.equal(afterAdding(loan, []).roomUsd6, 34_500_000n);
assert.equal(afterAdding(loan, [spy]).roomUsd6, 109_000_000n);
assert.equal(afterAdding({ ...loan, owedUsd6: "60000000" }, []).roomUsd6, 0n); // over the limit is 0, not negative

const l = (owed: string, rateBps: number) => ({ collateralUsd6: "100000000", owedUsd6: owed, interestUsd6: "1", borrowRoomUsd6: "2", rateBps });
const t = loanTotals([l("30000000", 400), l("10000000", 800)]);
assert.deepEqual([t.net, t.owed, t.rateBps, t.room], [160_000_000n, 40_000_000n, 500, 4n]);
assert.equal(loanTotals([]).rateBps, 0);

const h = (o: Partial<LoanHistory>) => ({ assets: [], debtUsd6: "0", feeUsd6: "0", kind: "open", ...o }) as LoanHistory;
const f = (u: string) => `$${Number(u) / 1e6}`, a = (qty: string) => [{ assetId: "x", name: "X", token: "NVDAx", qty }];
assert.equal(historyText(h({ debtUsd6: "5000000", assets: a("0.5") }), f).title, "Borrowed $5");
assert.equal(historyText(h({ partial: true, assets: a("0.5") }), f).title, "Locked stock, nothing borrowed");
assert.equal(historyText(h({ kind: "close", partial: true, debtUsd6: "-5000000" }), f).title, "Repaid $5, then stopped");
assert.deepEqual(historyText(h({ kind: "withdraw", assets: a("-0.5") }), f), { title: "Took stock back", stocks: "0.5 NVDAx" });
console.log("loan-math ok");

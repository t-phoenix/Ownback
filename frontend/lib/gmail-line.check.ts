import assert from "node:assert/strict";
import type { GmailState } from "./api";
import { gmailLine } from "./gmail-line";

const on = { enabled: true, email: "a@b.c" }, run = (status: string) => ({ status }) as GmailState["lastRun"];
const cases: [Partial<GmailState>, string, string | undefined][] = [
  [{ state: "no_access", enabled: false }, "Gmail isn't available yet", undefined],
  [{ state: "no_access", enabled: true }, "Connect Gmail", "connect"],
  [{ ...on, enabled: false, state: "found" }, "Gmail is paused", "open"],
  [{ ...on, state: "revoked" }, "Gmail disconnected", "connect"],
  [{ ...on, state: "scanning", lastRun: run("running") }, "Looking through your inbox…", "open"],
  [{ ...on, state: "found", lastRun: run("failed"), counts: { waiting: 3, toCheck: 0, read: 0 } }, "The last check didn't finish", "open"],
  [{ ...on, state: "found", lastRun: run("done"), counts: { waiting: 1, toCheck: 2, read: 0 } }, "1 email to read", "open"],
  [{ ...on, state: "caught_up", lastRun: run("done"), counts: { waiting: 0, toCheck: 2, read: 0 } }, "2 invoices to check", "open"],
  [{ ...on, state: "caught_up", lastRun: run("done"), counts: { waiting: 0, toCheck: 0, read: 9 } }, "Gmail is up to date", "open"],
  [{ ...on, state: "caught_up" }, "Gmail connected", "open"],
];
for (const [g, title, go] of cases) { const l = gmailLine(g as GmailState); assert.equal(l.title, title); assert.equal(l.go, go, title); }
console.log("gmail line ok");

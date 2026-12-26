import type { GmailState } from "./api";

export type GmailLine = { title: string; sub: string; go?: "connect" | "open"; warn?: boolean; busy?: boolean };
const many = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

/** What to say, and what a tap does, for every state the Gmail connection can be in. First match wins. */
export function gmailLine(g: GmailState): GmailLine {
  const n = g.counts, on = g.enabled !== false;
  if (!g.email) return on ? { title: "Connect Gmail", sub: "Finds your order and invoice emails. Read-only.", go: "connect" } : { title: "Gmail isn't available yet", sub: "You can still snap, say or type a purchase." };
  if (!on) return { title: "Gmail is paused", sub: "We can't look for new invoices right now. What you have stays.", go: "open", warn: true };
  if (g.state === "revoked") return { title: "Gmail disconnected", sub: "Google ended our access. What you have stays.", go: "connect", warn: true };
  if (g.state === "scanning") return { title: "Looking through your inbox…", sub: "You can leave this page; it carries on.", go: "open", busy: true };
  if (g.lastRun?.status === "failed") return { title: "The last check didn't finish", sub: "Open to try again.", go: "open", warn: true };
  if (n?.waiting) return { title: `${many(n.waiting, "email")} to read`, sub: "Pick the ones you want from your Gmail.", go: "open" };
  if (n?.toCheck) return { title: `${many(n.toCheck, "invoice")} to check`, sub: "Something didn't add up. Have a look.", go: "open" };
  return g.lastRun ? { title: "Gmail is up to date", sub: "Open to look for new invoices.", go: "open" } : { title: "Gmail connected", sub: "Open to look for your invoices.", go: "open" };
}

import type { InvoiceRow } from "./api";

export type Group = { key: string; name: string; rows: InvoiceRow[]; /** The printed total of its emails, when they share a currency. Refunds and copies stay out. */ total?: { amount: string; currency: string } };

const cents = (a: string) => { const [w, f = ""] = a.split("."); return BigInt(w) * 100n + BigInt(f.padEnd(2, "0").slice(0, 2)); };
function totalOf(rows: InvoiceRow[]): Group["total"] {
  const own = rows.filter(r => r.local && r.docType !== "refund" && !r.duplicateOf), currency = own[0]?.local!.currency;
  if (!currency || own.some(r => r.local!.currency !== currency)) return undefined;
  const c = own.reduce((n, r) => n + cents(r.local!.amount), 0n);
  return { amount: `${c / 100n}.${String(c % 100n).padStart(2, "0")}`, currency };
}

/** Rows arrive newest first. Senders with the most emails lead (that's where a tidy-up pays off); months stay newest first. */
export function groupRows(items: InvoiceRow[], by: "sender" | "date"): Group[] {
  const groups = new Map<string, Group>();
  for (const i of items) {
    const month = i.date ? new Date(`${i.date.slice(0, 7)}-01T00:00:00`).toLocaleDateString([], { month: "long", year: "numeric" }) : "No date";
    const name = by === "date" ? month : i.shop || "Unknown sender", key = by === "date" ? month : i.brand ?? `${name}\n${i.from ?? ""}`; // two unknown shops can share a name
    const g = groups.get(key);
    if (g) g.rows.push(i); else groups.set(key, { key, name, rows: [i] });
  }
  const out = [...groups.values()].map(g => ({ ...g, total: totalOf(g.rows) }));
  return by === "date" ? out : out.sort((a, b) => b.rows.length - a.rows.length);
}

/** Read, a real purchase, with products on it, and not already matched. */
export const canFill = (i: InvoiceRow) => i.state === "read" && i.docType !== "refund" && !i.purchaseId && !i.duplicateOf && i.category !== "private" && (i.items ?? 0) > 0;

import type { InvoiceRow } from "./api";

export type Group = { key: string; name: string; rows: InvoiceRow[] };
/** Rows arrive newest first. Senders with the most emails lead (that's where a tidy-up pays off); months stay newest first. */
export function groupRows(items: InvoiceRow[], by: "sender" | "date"): Group[] {
  const groups = new Map<string, Group>();
  for (const i of items) {
    const month = i.date ? new Date(`${i.date.slice(0, 7)}-01T00:00:00`).toLocaleDateString([], { month: "long", year: "numeric" }) : "No date";
    const name = by === "date" ? month : i.shop || "Unknown sender", key = by === "date" ? month : `${name}\n${i.from ?? ""}`; // two shops can share a name
    const g = groups.get(key);
    if (g) g.rows.push(i); else groups.set(key, { key, name, rows: [i] });
  }
  const out = [...groups.values()];
  return by === "date" ? out : out.sort((a, b) => b.rows.length - a.rows.length);
}

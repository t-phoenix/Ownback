/** Activity screen helpers: the reader's own days, and which chips to offer. */
import type { ActivityCategory, ActivityItem } from "./api";

export const ACTIVITY_LABEL: Record<ActivityCategory, string> = {
  receipt: "Receipts", buy: "Buys", sell: "Sells", funds: "Funds added", send: "Sent", move: "Moves", loan: "Loans", reward: "Rewards", rules: "Rules", notice: "Reminders",
};
const ORDER = Object.keys(ACTIVITY_LABEL) as ActivityCategory[];

export const chipsOf = (items: ActivityItem[]) => ORDER.filter(c => items.some(i => (i.category ?? "notice") === c));

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
/** "Today", "Yesterday", "Sat, 20 Dec", with the year once it isn't this one. */
export function dayLabel(at: Date, now = new Date()): string {
  if (dayKey(at) === dayKey(now)) return "Today";
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (dayKey(at) === dayKey(y)) return "Yesterday";
  return at.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", ...(at.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

/** Newest first, grouped by local day. */
export function byDay(items: ActivityItem[], now = new Date()): { label: string; items: ActivityItem[] }[] {
  const out: { label: string; items: ActivityItem[] }[] = [];
  for (const i of [...items].sort((a, b) => b.at.localeCompare(a.at))) {
    const label = dayLabel(new Date(i.at), now);
    if (out.at(-1)?.label === label) out.at(-1)!.items.push(i); else out.push({ label, items: [i] });
  }
  return out;
}

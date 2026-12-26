import type { Allocation, PendingPurchase } from "./api";

export type JarTotal = { assetId: string; name: string; icon?: string; usd6: bigint; from: number };
/** What each jar gets from all of these purchases together, biggest first. */
export function jarTotals(items: PendingPurchase[]): JarTotal[] {
  const m = new Map<string, JarTotal>();
  for (const p of items) for (const a of picked(p)) {
    const t = m.get(a.assetId) ?? { assetId: a.assetId, name: a.name, icon: a.icon, usd6: 0n, from: 0 };
    t.usd6 += BigInt(a.amountUsd6); t.from++; m.set(a.assetId, t);
  }
  return [...m.values()].sort((a, b) => (b.usd6 > a.usd6 ? 1 : b.usd6 < a.usd6 ? -1 : 0));
}
/** The rows that get money; the same ones the single confirm screen starts from. */
export const picked = (p: PendingPurchase): Allocation[] => p.allocations.filter(a => a.selected && BigInt(a.amountUsd6) > 0n);

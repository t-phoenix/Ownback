/** How one purchase looks in a list (Purchases, Home). */
import { shopFace, categoryOf } from '../shared/brands.js';
import { toUsd6 } from '../shared/money.js';

export type PurchaseRow = { id: string; shop: string | null; amount_usd6: bigint | null; invest_usd6: bigint | null; purchased_on: string | null; status: string; items: unknown; currency: string | null; amount_local: string | null; category: string | null; source: string; created_at: Date };
/** Money is only "in jars" once the user confirmed it. */
const STATUS: Record<string, 'in_jar' | 'needs_review' | 'to_confirm' | 'skipped'> = { saved: 'in_jar', needs_review: 'needs_review', needs_details: 'needs_review', skipped: 'skipped' };

export function receiptRow(r: PurchaseRow) {
  const items = Array.isArray(r.items) ? (r.items as { name?: string; category?: string }[]) : [];
  const face = shopFace(r.shop);
  return {
    id: r.id, ...face, item: items[0]?.name ?? '', items: items.length, source: r.source, addedAt: r.created_at.toISOString(),
    local: { amount: r.amount_local ?? '0', currency: r.currency ?? 'USD' }, amountUsd6: toUsd6(r.amount_usd6 ?? 0n), date: r.purchased_on ?? '',
    status: STATUS[r.status] ?? ('to_confirm' as const), investUsd6: toUsd6(r.invest_usd6 ?? 0n), kind: categoryOf(face.shop, r.category, items[0]?.category, items[0]?.name), ...(r.category ? { category: r.category } : {}),
  };
}

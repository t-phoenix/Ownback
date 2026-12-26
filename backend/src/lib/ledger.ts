/**
 * Every purchase we know about, from Gmail and added by hand, with copies marked. Insights and Receipts both read this, so they always agree.
 * A copy is the same purchase in the books twice: an order email and its invoice, or one receipt snapped two times.
 */
import { getSql } from '../db/client.js';
import { brandOf, categoryOf, shopFace, shopKey } from '../shared/brands.js';

type Item = { name?: string; brand?: string | null; category?: string | null; qty?: number };
type Raw = { id: string; gmail: boolean; shop: string | null; domain: string | null; category: string | null; on: string; usd6: string; kind: 'spend' | 'refund' | 'due'; items: Item[] | null; tax: string | null; total: string | null; currency: string | null; separate: boolean; corrected: boolean };
export type Entry = Omit<Raw, 'domain' | 'corrected' | 'separate' | 'category' | 'shop'> & { shop: string; brand?: string; logo?: string; shopId: string; category: string; copyOf?: string };

const goods = (items: Item[] | null) => (items ?? []).flatMap((i) => (i.name ? [shopKey(i.name)] : [])).sort().join('|');

export async function ledger(userId: string, from = '1900-01-01', to = '2999-12-31'): Promise<Entry[]> {
  // shortcut: sums in memory, capped at 20,000 rows a period; move to SQL GROUP BY when anyone gets near it.
  const rows = await getSql()<Raw[]>`
    SELECT * FROM (
      SELECT DISTINCT ON (COALESCE(duplicate_of, message_id)) message_id AS id, true AS gmail, shop, sender_domain AS domain, category, sent_on::text AS on, amount_usd6::text AS usd6,
        CASE WHEN doc_type = 'refund' OR pay_status = 'refunded' THEN 'refund' WHEN pay_status = 'due' THEN 'due' ELSE 'spend' END AS kind,
        facts->'items' AS items, facts->>'tax' AS tax, amount_local::text AS total, currency, false AS separate, COALESCE((facts->>'corrected')::boolean, false) AS corrected, sent_at AS at, 0 AS rank
      FROM gmail_messages WHERE user_id = ${userId}::uuid AND read_state = 'read' AND amount_usd6 IS NOT NULL
      ORDER BY COALESCE(duplicate_of, message_id), duplicate_of IS NOT NULL, sent_at
    ) g WHERE g.on::date BETWEEN ${from}::date AND ${to}::date
    UNION ALL
    SELECT p.id::text, false, p.shop, NULL, p.analysis->>'category', p.purchased_on::text, p.amount_usd6::text, 'spend', p.items, p.details->>'tax', p.amount_local::text, p.currency, COALESCE((p.details->>'separate')::boolean, false), false, p.created_at,
      CASE WHEN p.status IN ('saved', 'confirming') THEN 1 ELSE 2 END
    FROM purchases p WHERE p.user_id = ${userId}::uuid AND p.status NOT IN ('deleted', 'read_failed', 'reading', 'needs_details') AND p.amount_usd6 > 0 AND p.purchased_on BETWEEN ${from}::date AND ${to}::date
      AND NOT EXISTS (SELECT 1 FROM gmail_messages m WHERE m.user_id = p.user_id AND m.message_id = p.gmail_message_id AND m.read_state IN ('read', 'check'))
    ORDER BY rank, at LIMIT 20000`;
  const seen = new Map<string, { id: string; shopId: string; goods: string }[]>();
  return rows.map(({ domain, corrected, separate, ...r }) => {
    const items = Array.isArray(r.items) ? r.items : [], makers = new Set(items.map((i) => i.brand).filter(Boolean));
    // Typed in without a shop: the maker is the best name we have.
    const face = shopFace(r.gmail || (r.shop && r.shop !== 'Receipt') ? r.shop : makers.size === 1 ? [...makers][0] : null, domain);
    const e: Entry = { ...r, ...face, items, shopId: face.brand ?? shopKey(face.shop), category: r.category ?? 'other' };
    if (!r.gmail) e.category = categoryOf(face.shop, r.category, items[0]?.category, items[0]?.name);
    else if (e.category === 'other' && !corrected) e.category = brandOf(face.shop)?.category ?? 'other';
    const key = `${r.on}|${r.currency}|${r.total}`, same = seen.get(key) ?? [], mine = { id: r.id, shopId: e.shopId, goods: goods(items) };
    // Two emails without a shared order number can be two real purchases (two rides at one price), so only hand-added rows are ever folded in here.
    const first = !r.gmail && !separate && r.kind === 'spend' ? same.find((s) => (s.shopId && s.shopId === mine.shopId) || (s.goods && s.goods === mine.goods)) : undefined;
    if (first) e.copyOf = first.id; else if (r.kind === 'spend') seen.set(key, [...same, mine]);
    return e;
  });
}

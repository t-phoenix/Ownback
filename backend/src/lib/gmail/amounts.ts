/** "Show amounts": opens listed emails in memory, only when the user asks, and keeps nothing but the printed total. No AI, no charge. */
import { getSql } from '../../db/client.js';
import { content } from './email.js';
import { fromJsonLd, printedTotal } from './facts.js';
import { fullMessage } from './google.js';

const AT_ONCE = 5, PER_CALL = 40;
export async function findAmounts(userId: string): Promise<{ checked: number; found: number; left: number }> {
  const sql = getSql(), open = sql`user_id = ${userId}::uuid AND read_state IN ('found', 'failed') AND amount_local IS NULL AND facts IS NULL`;
  const ids = (await sql<{ id: string }[]>`SELECT message_id AS id FROM gmail_messages WHERE ${open} ORDER BY sent_at DESC NULLS LAST LIMIT ${PER_CALL}`).map((r) => r.id);
  let found = 0;
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    await Promise.all(ids.slice(i, i + AT_ONCE).map(async (id) => {
      const mail = await fullMessage(userId, id), c = mail && content(mail), ld = c && fromJsonLd(c.jsonLd);
      const t = ld?.total && ld.currency ? { total: ld.total, currency: ld.currency } : c ? printedTotal(c.text.slice(0, 60_000)) : null;
      // `peeked` alone means "we looked and it isn't printed", so the same email is never opened twice for this.
      const done = await sql`UPDATE gmail_messages SET amount_local = ${t?.total ?? null}::numeric, currency = ${t?.currency ?? null}, facts = ${sql.json({ peeked: true })} WHERE ${open} AND message_id = ${id} RETURNING 1`;
      if (t && done.length) found++;
    }));
  }
  const [n] = await sql<{ left: number }[]>`SELECT count(*)::int AS left FROM gmail_messages WHERE ${open}`;
  return { checked: ids.length, found, left: n!.left };
}

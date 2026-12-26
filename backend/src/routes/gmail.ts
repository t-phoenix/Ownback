/** Gmail: connect, fetch new invoices by hand, run history, and the list (docs/22). Emails are never stored; reading them is a paid job in routes/ai.ts. */
import { Hono } from 'hono';
import type { TransactionSql } from 'postgres';
import { z } from 'zod';
import { getSql } from '../db/client.js';
import { categoryOf, shopFace } from '../shared/brands.js';
import { ApiError } from '../shared/errors.js';
import { jsonError, requireCsrf, requireUser } from '../lib/http.js';
import { grantOnce } from '../lib/credit.js';
import { decimalToCents, localCentsToUsd6, rateToScaled, usdRate } from '../lib/fx.js';
import { findAmounts } from '../lib/gmail/amounts.js';
import { CATEGORIES } from '../lib/gmail/facts.js';
import { runJson, startFetch, stopFetch, type Run } from '../lib/gmail/fetch.js';
import { connectUrl, disconnect, finishConnect, gmailEnabled, readState, requireGmail } from '../lib/gmail/google.js';

export const gmailRoutes = new Hono();
const bad = (e: unknown) => (e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

gmailRoutes.get('/gmail/state', async (c) => {
  try {
    const user = await requireUser(c), sql = getSql();
    const [conn] = await sql<{ state: string; email: string; connected_at: Date }[]>`SELECT state, email, connected_at FROM gmail_connections WHERE user_id = ${user.id}::uuid`;
    const on = gmailEnabled();
    if (!conn) return c.json({ state: 'no_access', enabled: on });
    const runs = await sql<Run[]>`SELECT * FROM gmail_runs WHERE user_id = ${user.id}::uuid ORDER BY started_at DESC LIMIT 1`;
    const [n] = await sql<{ found: number; to_check: number; read: number; filtered: number; since: Date | null }[]>`
      SELECT count(*) FILTER (WHERE read_state IN ('found', 'failed'))::int AS found, count(*) FILTER (WHERE read_state = 'ignored' AND check_reason IS NOT NULL)::int AS filtered, count(*) FILTER (WHERE read_state = 'check')::int AS to_check, count(*) FILTER (WHERE read_state = 'read')::int AS read,
        (SELECT min(from_at) FROM gmail_runs WHERE user_id = ${user.id}::uuid AND status = 'done') AS since FROM gmail_messages WHERE user_id = ${user.id}::uuid`;
    const last = runs[0];
    return c.json({
      state: conn.state === 'revoked' ? 'revoked' : last?.status === 'running' ? 'scanning' : n!.found ? 'found' : 'caught_up', enabled: on, email: conn.email, connectedAt: conn.connected_at.toISOString(),
      counts: { waiting: n!.found, toCheck: n!.to_check, read: n!.read, filtered: n!.filtered }, ...(last ? { lastRun: runJson(last) } : {}), ...(n!.since ? { coveredFrom: n!.since.toISOString() } : {}),
    });
  } catch (e) { return jsonError(c, e); }
});

gmailRoutes.post('/gmail/connect', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    requireGmail();
    const { client } = z.object({ client: z.enum(['web', 'native']).default('web') }).parse(await c.req.json().catch(() => ({})));
    return c.json({ authUrl: connectUrl(user.id, client, user.email) });
  } catch (e) { return jsonError(c, bad(e)); }
});

/** Google's way back. It links nothing: the signed-in app has to finish. The code goes after `#`, which browsers never send to a server or a log. */
gmailRoutes.get('/gmail/callback', (c) => {
  const state = c.req.query('state') ?? '', code = c.req.query('code') ?? '';
  const hash = new URLSearchParams(c.req.query('error') || !code ? { error: 'denied' } : { code, state });
  c.header('Cache-Control', 'no-store');
  c.header('Referrer-Policy', 'no-referrer');
  return c.redirect(`${readState(state)?.client === 'native' ? 'ownback://gmail/finish' : '/gmail/finish'}#${hash}`);
});

gmailRoutes.post('/gmail/finish', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    requireGmail();
    const { code, state } = z.object({ code: z.string().min(1).max(2_000), state: z.string().min(1).max(4_000) }).parse(await c.req.json());
    const { email, sub } = await finishConnect(user.id, code, state);
    await grantOnce(user.id, sub);
    return c.json({ email });
  } catch (e) { return jsonError(c, bad(e)); }
});

/** The "Fetch new invoices" button. `months` looks further back (0 = everything). */
gmailRoutes.post('/gmail/scan', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    requireGmail();
    const { months } = z.object({ months: z.number().int().min(0).max(240).optional() }).parse(await c.req.json().catch(() => ({})));
    return c.json({ state: 'scanning', run: runJson(await startFetch(user.id, months === 0 ? 240 : months)) });
  } catch (e) { return jsonError(c, bad(e)); }
});
gmailRoutes.delete('/gmail/scan', async (c) => {
  try { requireCsrf(c); await stopFetch((await requireUser(c)).id); return c.body(null, 204); } catch (e) { return jsonError(c, e); }
});
gmailRoutes.get('/gmail/runs', async (c) => {
  try {
    const user = await requireUser(c);
    return c.json({ runs: (await getSql()<Run[]>`SELECT * FROM gmail_runs WHERE user_id = ${user.id}::uuid ORDER BY started_at DESC LIMIT 50`).map(runJson) });
  } catch (e) { return jsonError(c, e); }
});

type Msg = { message_id: string; sender_domain: string | null; sender_name: string | null; sender_ok: boolean | null; sent_at: Date | null; doc_type: string | null; read_state: string; check_reason: string | null; shop: string | null; summary: string | null; category: string | null; amount_local: string | null; currency: string | null; amount_usd6: string | null; sent_on: string; pay_status: string | null; order_no: string | null; invoice_no: string | null; due_on: string | null; renews_on: string | null; return_by: string | null; duplicate_of: string | null; purchase_id: string | null; status: string; facts: Record<string, unknown> | null };
const COLS = 'message_id, sender_domain, sender_name, sender_ok, sent_at, doc_type, read_state, check_reason, shop, summary, category, amount_local::text, currency, amount_usd6::text, sent_on::text, pay_status, order_no, invoice_no, due_on::text, renews_on::text, return_by::text, duplicate_of, purchase_id, status, facts';
const row = (m: Msg) => ({
  messageId: m.message_id, ...shopFace(m.shop ?? m.sender_name ?? m.sender_domain, m.sender_domain), ...(m.sent_at ? { at: m.sent_at.toISOString() } : {}), items: ((m.facts?.items as unknown[] | undefined) ?? []).length, summary: m.summary ?? '', kind: m.category ?? categoryOf(shopFace(m.shop ?? m.sender_name, m.sender_domain).shop, m.summary), docType: m.doc_type, date: m.sent_on, state: m.read_state, from: m.sender_domain, status: m.status,
  ...(m.amount_local && m.currency ? { local: { amount: m.amount_local, currency: m.currency } } : {}), ...(m.amount_usd6 ? { amountUsd6: m.amount_usd6 } : {}),
  ...(m.category ? { category: m.category } : {}), ...(m.check_reason && m.check_reason !== 'kept' ? { checkReason: m.check_reason } : {}), ...(m.duplicate_of ? { duplicateOf: m.duplicate_of } : {}), ...(m.purchase_id ? { purchaseId: m.purchase_id } : {}),
});

gmailRoutes.get('/gmail/invoices', async (c) => {
  try {
    const user = await requireUser(c), sql = getSql();
    const q = z.object({ state: z.enum(['all', 'found', 'read', 'check', 'filtered']).default('all'), from: day.optional(), to: day.optional(), q: z.string().trim().max(60).optional(), before: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(c.req.query());
    const list = await sql<Msg[]>`SELECT ${sql.unsafe(COLS)} FROM gmail_messages WHERE user_id = ${user.id}::uuid AND
      ${q.state === 'filtered' ? sql`read_state = 'ignored' AND check_reason IS NOT NULL` : sql`read_state <> 'ignored'`}
      ${q.state === 'all' || q.state === 'filtered' ? sql`` : q.state === 'found' ? sql`AND read_state IN ('found', 'queued', 'failed')` : sql`AND read_state = ${q.state}`}
      ${q.from ? sql`AND sent_on >= ${q.from}::date` : sql``} ${q.to ? sql`AND sent_on <= ${q.to}::date` : sql``}
      ${q.q ? sql`AND strpos(lower(concat_ws(' ', shop, sender_name, sender_domain, summary)), ${q.q.toLowerCase()}) > 0` : sql``}
      ${q.before ? sql`AND sent_at < ${q.before}::timestamptz` : sql``} ORDER BY sent_at DESC NULLS LAST, message_id LIMIT ${q.limit}`;
    return c.json({ items: list.map(row), ...(list.length === q.limit && list.at(-1)!.sent_at ? { nextBefore: list.at(-1)!.sent_at!.toISOString() } : {}) });
  } catch (e) { return jsonError(c, bad(e)); }
});

/** Finds the printed totals of up to 40 unread invoices a call; the app calls again while `left` is above 0. */
const looking = new Set<string>();
gmailRoutes.post('/gmail/amounts', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    requireGmail();
    if (looking.has(user.id)) throw new ApiError('RATE_LIMITED', { retryAfterMs: 5_000 });
    looking.add(user.id);
    try { return c.json(await findAmounts(user.id)); } finally { looking.delete(user.id); }
  } catch (e) { return jsonError(c, bad(e)); }
});

const FORGET = "read_state = 'ignored', check_reason = NULL, sender_domain = NULL, sender_name = NULL, shop = NULL, summary = NULL, category = NULL, amount_local = NULL, currency = NULL, amount_usd6 = NULL, sent_on = NULL, pay_status = NULL, order_no = NULL, invoice_no = NULL, due_on = NULL, renews_on = NULL, return_by = NULL, facts = NULL, duplicate_of = NULL, purchase_id = NULL";
/** Before these rows are forgotten (or stop matching), the oldest copy of each takes its place, so the purchase still counts, once. */
async function passOn(tx: TransactionSql, userId: string, ids: string[]) {
  await tx`WITH heir AS (SELECT DISTINCT ON (duplicate_of) duplicate_of AS old, message_id AS id FROM gmail_messages WHERE user_id = ${userId}::uuid AND duplicate_of = ANY(${ids}) AND NOT message_id = ANY(${ids}) ORDER BY duplicate_of, sent_at, message_id)
    UPDATE gmail_messages m SET duplicate_of = NULLIF(h.id, m.message_id), purchase_id = CASE WHEN h.id = m.message_id THEN COALESCE(m.purchase_id, o.purchase_id) ELSE m.purchase_id END
    FROM heir h JOIN gmail_messages o ON o.user_id = ${userId}::uuid AND o.message_id = h.old WHERE m.user_id = ${userId}::uuid AND m.duplicate_of = h.old AND NOT m.message_id = ANY(${ids})`;
}
/**
 * Tidying many rows at once. `remove` and `hide_sender` only move unread rows to "Filtered out"; `undo` takes that back; `restore` also tells later
 * fetches to trust the sender; `forget` wipes what we kept. Rows being read right now are never touched. Answers with the rows it changed.
 */
gmailRoutes.post('/gmail/invoices/bulk', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c), sql = getSql();
    const { action, ids } = z.object({ action: z.enum(['remove', 'hide_sender', 'undo', 'restore', 'forget']), ids: z.array(z.string().min(1).max(64)).min(1).max(2_000) }).parse(await c.req.json());
    const mine = sql`user_id = ${user.id}::uuid`, picked = sql`message_id = ANY(${ids})`;
    const sameSender = sql`EXISTS (SELECT 1 FROM gmail_messages p WHERE p.user_id = ${user.id}::uuid AND p.message_id = ANY(${ids}) AND p.sender_name IS NOT NULL
      AND p.sender_name = m.sender_name AND p.sender_domain IS NOT DISTINCT FROM m.sender_domain)`;
    const changed = await sql.begin(async (tx) => {
      if (action === 'remove') return tx<{ id: string }[]>`UPDATE gmail_messages SET read_state = 'ignored', check_reason = 'removed' WHERE ${mine} AND ${picked} AND read_state IN ('found', 'failed') RETURNING message_id AS id`;
      if (action === 'hide_sender') return tx<{ id: string }[]>`UPDATE gmail_messages m SET read_state = 'ignored', check_reason = 'hidden_sender' WHERE ${mine} AND read_state IN ('found', 'failed') AND ${sameSender} RETURNING message_id AS id`;
      if (action === 'undo') return tx<{ id: string }[]>`UPDATE gmail_messages SET read_state = 'found', check_reason = NULL WHERE ${mine} AND ${picked} AND read_state = 'ignored' AND check_reason IN ('removed', 'hidden_sender') RETURNING message_id AS id`;
      if (action === 'forget') await passOn(tx, user.id, (await tx<{ id: string }[]>`SELECT message_id AS id FROM gmail_messages WHERE ${mine} AND ${picked} AND read_state <> 'queued'`).map((r) => r.id));
      if (action === 'forget') return tx<{ id: string }[]>`UPDATE gmail_messages SET ${tx.unsafe(FORGET)} WHERE ${mine} AND ${picked} AND read_state <> 'queued' RETURNING message_id AS id`;
      await tx`UPDATE gmail_messages m SET check_reason = 'removed' WHERE ${mine} AND check_reason = 'hidden_sender' AND ${sameSender}`; // the sender is welcome again
      return tx<{ id: string }[]>`UPDATE gmail_messages SET read_state = 'found', check_reason = 'kept' WHERE ${mine} AND ${picked} AND read_state = 'ignored' AND check_reason IS NOT NULL RETURNING message_id AS id`;
    });
    return c.json({ ids: changed.map((r) => r.id) });
  } catch (e) { return jsonError(c, bad(e)); }
});

async function load(userId: string, id: string): Promise<Msg> {
  const sql = getSql();
  const [m] = await sql<Msg[]>`SELECT ${sql.unsafe(COLS)} FROM gmail_messages WHERE user_id = ${userId}::uuid AND message_id = ${id} AND read_state <> 'ignored'`;
  if (!m) throw new ApiError('NOT_FOUND');
  return m;
}
const detail = (m: Msg) => ({ ...row(m), senderDomain: m.sender_domain, senderOk: m.sender_ok, receivedAt: m.sent_at?.toISOString(), payStatus: m.pay_status, orderNo: m.order_no, invoiceNo: m.invoice_no, dueOn: m.due_on, renewsOn: m.renews_on, returnBy: m.return_by, facts: m.facts ?? {} });
gmailRoutes.get('/gmail/invoices/:id', async (c) => {
  try { return c.json(detail(await load((await requireUser(c)).id, c.req.param('id')))); } catch (e) { return jsonError(c, e); }
});

/** The user confirms or corrects a read invoice. Their word settles a "Check this". */
gmailRoutes.patch('/gmail/invoices/:id', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c), id = c.req.param('id');
    const b = z.object({ shop: z.string().trim().min(1).max(80), total: z.string().regex(/^\d{1,11}(\.\d{1,2})?$/), currency: z.string().regex(/^[A-Za-z]{3}$/).transform((x) => x.toUpperCase()), date: day, category: z.enum(CATEGORIES) }).parse(await c.req.json());
    const m = await load(user.id, id);
    if (m.read_state !== 'read' && m.read_state !== 'check') throw new ApiError('VALIDATION', { reason: 'not_read_yet' });
    if (decimalToCents(b.total) <= 0n) throw new ApiError('VALIDATION', { reason: 'total' });
    const fx = await usdRate(b.currency, b.date).catch(() => { throw new ApiError('VALIDATION', { reason: 'no_fx' }); });
    // A different total is a different purchase: it stops being a copy, and its own copies stop following it.
    const same = m.currency === b.currency && m.amount_local !== null && decimalToCents(m.amount_local) === decimalToCents(b.total);
    await getSql().begin(async (tx) => {
    if (!same) await passOn(tx, user.id, [id]);
    await tx`UPDATE gmail_messages SET shop = ${b.shop}, amount_local = ${b.total}::numeric, currency = ${b.currency}, sent_on = ${b.date}::date, category = ${b.category}, read_state = 'read', check_reason = NULL,
      amount_usd6 = ${localCentsToUsd6(decimalToCents(b.total), rateToScaled(fx.rate)).toString()}::bigint, facts = COALESCE(facts, '{}'::jsonb) || ${tx.json({ corrected: true, fxRate: fx.rate, fxDate: fx.date })}
      ${same ? tx`` : tx`, duplicate_of = NULL`}
      WHERE user_id = ${user.id}::uuid AND message_id = ${id}`;
    });
    return c.json(detail(await load(user.id, id)));
  } catch (e) { return jsonError(c, bad(e)); }
});
/** Forgets everything we kept about one email. The bare ID stays so a later fetch doesn't bring it back. */
gmailRoutes.delete('/gmail/invoices/:id', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    const id = c.req.param('id');
    await getSql().begin(async (tx) => { await passOn(tx, user.id, [id]); await tx`UPDATE gmail_messages SET ${tx.unsafe(FORGET)} WHERE user_id = ${user.id}::uuid AND message_id = ${id}`; });
    return c.body(null, 204);
  } catch (e) { return jsonError(c, e); }
});

/** Disconnect. `?facts=delete` also forgets every invoice and insight; otherwise what was read stays and unread rows go. */
gmailRoutes.delete('/gmail', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c), sql = getSql(), all = c.req.query('facts') === 'delete';
    await stopFetch(user.id);
    await disconnect(user.id);
    await sql.begin(async (tx) => {
      await tx`DELETE FROM gmail_runs WHERE user_id = ${user.id}::uuid`;
      await tx`DELETE FROM gmail_messages WHERE user_id = ${user.id}::uuid ${all ? tx`` : tx`AND read_state NOT IN ('read', 'check')`}`;
      if (all) await tx`DELETE FROM insight_notes WHERE user_id = ${user.id}::uuid`;
    });
    return c.body(null, 204);
  } catch (e) { return jsonError(c, e); }
});

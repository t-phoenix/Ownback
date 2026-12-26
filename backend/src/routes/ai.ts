/** AI credit, paid AI jobs and Insights (docs/22 § Money rules). */
import { Hono } from 'hono';
import { z } from 'zod';
import { getSql } from '../db/client.js';
import { ApiError } from '../shared/errors.js';
import { jsonError, requireCsrf, requireUser } from '../lib/http.js';
import { confirmTopup, credit, endJob, feeBps, MAX_TOPUP, MIN_TOPUP, PRICE, startJob, topupFor, treasury, unitsFor, type JobKind } from '../lib/credit.js';
import { mockChain } from '../lib/env.js';
import { arcUsdcBalance } from '../lib/buy-pipeline.js';
import { requireGmail } from '../lib/gmail/google.js';
import { runJob } from '../lib/gmail/jobs.js';
import { insights } from '../lib/insights.js';
import { arcReserveUsd6, arcTransferCall } from '../lib/wallet-send.js';

export const aiRoutes = new Hono();
const bad = (e: unknown) => (e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)));
const MAX_ITEMS = { read: 2_000, match: 20 };
const Scope = z.object({ kind: z.enum(['read', 'match', 'explain']), ids: z.array(z.string().max(64)).max(2_000).optional(), from: day.optional(), to: day.optional() })
  .refine((s) => s.kind !== 'explain' || (s.from && s.to && s.from <= s.to));

/** Turns "these ones" or "everything in March" into the rows a job may really work on. */
async function resolve(userId: string, s: z.infer<typeof Scope>): Promise<{ ids: string[]; units: number; products: number }> {
  if (s.kind === 'explain') return { ids: [], units: 1, products: 0 };
  const sql = getSql();
  const rows = await sql<{ id: string; n: number }[]>`SELECT message_id AS id, jsonb_array_length(COALESCE(facts->'items', '[]'::jsonb)) AS n FROM gmail_messages WHERE user_id = ${userId}::uuid
    AND ${s.kind === 'read' ? sql`read_state IN ('found', 'failed')` : sql`read_state = 'read' AND purchase_id IS NULL AND duplicate_of IS NULL AND doc_type <> 'refund' AND category <> 'private' AND amount_local > 0 AND jsonb_array_length(COALESCE(facts->'items', '[]'::jsonb)) > 0`}
    ${s.ids ? sql`AND message_id = ANY(${s.ids})` : sql``} ${s.from ? sql`AND sent_on >= ${s.from}::date` : sql``} ${s.to ? sql`AND sent_on <= ${s.to}::date` : sql``}
    ORDER BY sent_at DESC LIMIT ${MAX_ITEMS[s.kind]}`;
  return { ids: rows.map((r) => r.id), units: rows.reduce((t, r) => t + unitsFor(s.kind, r.n), 0), products: rows.reduce((t, r) => t + r.n, 0) };
}
async function quote(userId: string, kind: JobKind, r: { ids: string[]; units: number; products: number }) {
  const n = BigInt(r.units), count = kind === 'explain' ? 1 : r.ids.length, max = PRICE[kind].max * n, { available } = await credit(userId), short = max > available ? max - available : 0n;
  return { kind, count, ...(kind === 'match' ? { products: r.products } : {}), estUsd6: (PRICE[kind].est * n).toString(), maxUsd6: max.toString(), creditUsd6: available.toString(), shortUsd6: short.toString(), payUsd6: topupFor(short).toString() };
}

aiRoutes.post('/ai/quote', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c), s = Scope.parse(await c.req.json());
    return c.json(await quote(user.id, s.kind, await resolve(user.id, s)));
  } catch (e) { return jsonError(c, bad(e)); }
});

type Job = { id: string; kind: JobKind; status: string; total: number; done: number; failed: number; spent_usd6: string; max_usd6: string };
const jobJson = (j: Job) => ({ id: j.id, kind: j.kind, status: j.status, total: j.total, done: j.done, failed: j.failed, spentUsd6: String(j.spent_usd6), maxUsd6: String(j.max_usd6) });

/** Starts only if the credit covers the agreed maximum. */
aiRoutes.post('/ai/jobs', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c), raw = await c.req.json(), s = Scope.parse(raw), { maxUsd6 } = z.object({ maxUsd6: z.string().regex(/^\d{1,15}$/) }).parse(raw);
    requireGmail();
    if (s.kind === 'read') {
      const [conn] = await getSql()<{ state: string }[]>`SELECT state FROM gmail_connections WHERE user_id = ${user.id}::uuid`;
      if (!conn || conn.state === 'revoked') throw new ApiError('GMAIL_REVOKED');
    }
    const id = await startJob(user.id, s.kind, { ...(await resolve(user.id, s)), from: s.from, to: s.to, agreedMax: BigInt(maxUsd6) });
    setImmediate(() => void runJob(id).catch((e) => console.error('ai job failed', id, (e as Error).name)));
    return c.json({ jobId: id });
  } catch (e) { return jsonError(c, bad(e)); }
});
const loadJob = async (userId: string, id: string) => {
  const [j] = z.string().uuid().safeParse(id).success ? await getSql()<Job[]>`SELECT * FROM ai_jobs WHERE id = ${id}::uuid AND user_id = ${userId}::uuid` : [];
  if (!j) throw new ApiError('NOT_FOUND');
  return j;
};
aiRoutes.get('/ai/jobs/:id', async (c) => {
  try { return c.json(jobJson(await loadJob((await requireUser(c)).id, c.req.param('id')))); } catch (e) { return jsonError(c, e); }
});
aiRoutes.delete('/ai/jobs/:id', async (c) => {
  try {
    requireCsrf(c);
    const j = await loadJob((await requireUser(c)).id, c.req.param('id'));
    await endJob(j.id, 'stopped');
    return c.body(null, 204);
  } catch (e) { return jsonError(c, e); }
});

aiRoutes.get('/ai/credit', async (c) => {
  try {
    const user = await requireUser(c), sql = getSql(), to = treasury();
    const [a, history, [job]] = await Promise.all([
      credit(user.id), sql<{ id: string; kind: string; usd6: string; ref: string; at: Date }[]>`
        SELECT min(id::text) AS id, kind, sum(usd6)::text AS usd6, max(created_at) AS at, CASE WHEN kind = 'topup' THEN ref ELSE '' END AS ref FROM ai_ledger WHERE user_id = ${user.id}::uuid
        GROUP BY kind, CASE WHEN kind = 'charge' THEN split_part(ref, ':', 1) ELSE ref END, CASE WHEN kind = 'topup' THEN ref ELSE '' END ORDER BY max(created_at) DESC LIMIT 50`,
      sql<Job[]>`SELECT * FROM ai_jobs WHERE user_id = ${user.id}::uuid AND status = 'running'`,
    ]);
    return c.json({
      availableUsd6: a.available.toString(), reservedUsd6: a.reserved.toString(), canPay: !!to && !!user.evmAddress, feeBps: Number(feeBps()), minUsd6: MIN_TOPUP.toString(), maxUsd6: MAX_TOPUP.toString(),
      covers: { read: Number(a.available / PRICE.read.est), match: Number(a.available / PRICE.match.est) }, ...(job ? { job: jobJson(job) } : {}),
      history: history.map((h) => ({ id: h.id, kind: h.kind, usd6: h.usd6, at: h.at.toISOString(), ...(h.ref ? { txHash: h.ref } : {}) })),
    });
  } catch (e) { return jsonError(c, e); }
});

/** Builds the USDC transfer for the user to sign. Nothing is credited here. */
aiRoutes.post('/ai/credit/topup', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c), to = treasury();
    if (!to || !user.evmAddress || to.toLowerCase() === user.evmAddress.toLowerCase()) throw new ApiError('FEATURE_OFF');
    const usd6 = BigInt(z.object({ usd6: z.string().regex(/^\d{1,12}$/) }).parse(await c.req.json()).usd6);
    if (usd6 < MIN_TOPUP || usd6 > MAX_TOPUP) throw new ApiError('VALIDATION', { reason: 'topup_amount' });
    if (!mockChain()) {
      const [have, gas] = await Promise.all([arcUsdcBalance(user.evmAddress), arcReserveUsd6(1)]);
      if (have < usd6 + gas) throw new ApiError('INSUFFICIENT_FREE', { availableUsd6: (have > gas ? have - gas : 0n).toString(), where: 'arc' });
    }
    const { label: _l, ...call } = arcTransferCall(to, usd6);
    return c.json({ to, usd6: usd6.toString(), feeUsd6: ((usd6 * feeBps()) / 10_000n).toString(), action: { kind: 'evm_calls', chain: 'arc', calls: [call], labels: ['Pay for AI credit'], summary: 'Buy AI credit' } });
  } catch (e) { return jsonError(c, bad(e)); }
});
aiRoutes.post('/ai/credit/topup/confirm', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c), { txHash } = z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) }).parse(await c.req.json());
    if (!user.evmAddress) throw new ApiError('FEATURE_OFF');
    await confirmTopup(user.id, user.evmAddress, txHash);
    return c.json({ availableUsd6: (await credit(user.id)).available.toString() });
  } catch (e) { return jsonError(c, bad(e)); }
});

aiRoutes.get('/insights', async (c) => {
  try {
    const user = await requireUser(c), q = z.object({ from: day, to: day }).refine((x) => x.from <= x.to && Date.parse(x.to) - Date.parse(x.from) < 21 * 366 * 86_400_000).parse(c.req.query());
    return c.json(await insights(user.id, q.from, q.to));
  } catch (e) { return jsonError(c, bad(e)); }
});

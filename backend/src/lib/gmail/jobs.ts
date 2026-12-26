/** Paid AI work, one item at a time: read invoices, find who's behind a purchase, explain a period. Emails live in memory only while they are being read. */
import { getSql } from '../../db/client.js';
import { ApiError } from '../../shared/errors.js';
import { recentlyActive } from '../activity.js';
import { endJob, settleItem, unitsFor, type JobKind } from '../credit.js';
import { decimalToCents, localCentsToUsd6, rateToScaled, usdRate } from '../fx.js';
import { newId } from '../ids.js';
import { explain } from '../insights.js';
import { chatJson } from '../og/runs.js';
import { analysePurchase, type Rules } from '../og/read.js';
import { content, type DocType } from './email.js';
import { doubt, fromJsonLd, keep, parseEmailRead, READ_EMAIL, type Check } from './facts.js';
import { runFetch } from './fetch.js';
import { attachment, fullMessage } from './google.js';

const MAX_TEXT = 24_000;
type Job = { id: string; user_id: string; kind: JobKind; message_ids: string[]; from_on: string | null; to_on: string | null; total: number };
type Row = { message_id: string; doc_type: DocType | null; sender_ok: boolean | null; sent_on: string; sender_domain: string | null };

async function pdfText(data: Buffer): Promise<string> {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(data));
  return pdf.numPages > 20 ? '' : (await extractText(pdf, { mergePages: true })).text;
}
async function readOne(job: Job, id: string): Promise<boolean> {
  const sql = getSql();
  const [row] = await sql<Row[]>`SELECT message_id, doc_type, sender_ok, sent_on::text, sender_domain FROM gmail_messages WHERE user_id = ${job.user_id}::uuid AND message_id = ${id} AND read_state = 'queued'`;
  if (!row) return true; // read before a restart
  const stop = async (state: 'failed' | 'check' | 'ignored', why: string | null, ok: boolean, cost = 0n) => {
    await settleItem(job.id, id, cost, ok, async (tx) => { await tx`UPDATE gmail_messages SET read_state = ${state}, check_reason = ${why}, read_at = now() WHERE user_id = ${job.user_id}::uuid AND message_id = ${id}`; });
    return ok;
  };
  const mail = await fullMessage(job.user_id, id);
  if (!mail) return stop('failed', 'gone', false);
  const c = content(mail);
  let text = c.text.slice(0, MAX_TEXT), scanned = false;
  for (const p of c.pdfs) {
    try {
      const data = p.data ? Buffer.from(p.data, 'base64url') : p.attachmentId ? await attachment(job.user_id, id, p.attachmentId) : null;
      const t = data ? (await pdfText(data)).trim() : '';
      if (t) text = `${text.slice(0, MAX_TEXT / 2)}\n${t}`.slice(0, MAX_TEXT); else scanned = true;
    } catch (e) { if (e instanceof ApiError) throw e; scanned = true; }
  }
  const senderOk = row.sender_ok !== false;
  let read = fromJsonLd(c.jsonLd), cost = 0n;
  if (!read || doubt(read, text, true)) {
    const hint: Check | null = scanned ? 'scanned_pdf' : c.image ? 'image_only' : null;
    if (!/\d/.test(text)) return stop('check', hint ?? 'total', true);
    const out = await chatJson({
      purchaseId: null, who: { userId: job.user_id, jobId: job.id }, job: 'read_email', promptVersion: READ_EMAIL.version, json: true, maxTokens: 1_500, timeoutMs: 60_000,
      messages: [{ role: 'system', content: READ_EMAIL.system }, { role: 'user', content: `<email sent="${row.sent_on}" from="${row.sender_domain ?? 'unknown'}">\n${text.replace(/<\/?email/gi, '')}\n</email>` }],
      parse: parseEmailRead,
    });
    read = out.value;
    cost = out.costUsd6;
    if (!read.isInvoice) return stop('ignored', 'not_invoice', true, cost);
    if (hint && !read.total) return stop('check', hint, true, cost);
  }
  const k = keep(read, row.doc_type, row.sent_on);
  let why = doubt(read, text, senderOk), usd6: bigint | null = null, fx: { rate: string; date: string } | null = null;
  if (k.total && k.currency) {
    try { fx = await usdRate(k.currency, k.spentOn); usd6 = localCentsToUsd6(decimalToCents(k.total), rateToScaled(fx.rate)); } catch { why ??= 'no_fx'; }
  }
  await settleItem(job.id, id, cost, true, async (tx) => {
    // The same purchase often arrives twice (order, then invoice). Count it once.
    const [twin] = k.docType !== 'refund' && (k.orderNo || k.invoiceNo) ? await tx<{ message_id: string }[]>`
      SELECT message_id FROM gmail_messages WHERE user_id = ${job.user_id}::uuid AND message_id <> ${id} AND read_state IN ('read', 'check') AND duplicate_of IS NULL AND doc_type <> 'refund'
        AND sender_domain IS NOT DISTINCT FROM ${row.sender_domain} AND amount_local = ${k.total}::numeric AND currency = ${k.currency}
        AND (order_no = ${k.orderNo} OR invoice_no = ${k.invoiceNo}) ORDER BY sent_at LIMIT 1` : [];
    await tx`UPDATE gmail_messages SET read_state = ${why ? 'check' : 'read'}, check_reason = COALESCE(${why}, CASE WHEN check_reason = 'kept' THEN 'kept' END), read_at = now(), doc_type = ${k.docType}, shop = ${k.shop}, category = ${k.category},
      summary = ${k.facts.items[0]?.name ?? null}, amount_local = ${k.total}::numeric, currency = ${k.currency}, amount_usd6 = ${usd6?.toString() ?? null}::bigint, sent_on = ${k.spentOn}::date,
      pay_status = ${k.payStatus}, order_no = ${k.orderNo}, invoice_no = ${k.invoiceNo}, due_on = ${k.dueOn}, renews_on = ${k.renewsOn}, return_by = ${k.returnBy}, duplicate_of = ${twin?.message_id ?? null},
      facts = ${tx.json({ ...k.facts, ...(fx ? { fxRate: fx.rate, fxDate: fx.date } : {}) } as never)}
      ${k.category === 'private' ? tx`, sender_name = NULL, sender_domain = NULL` : tx``}
      WHERE user_id = ${job.user_id}::uuid AND message_id = ${id}`;
  });
  return true;
}

/** Runs the same private jury a snapped receipt gets, on every product. The result waits on the normal Confirm screen; nothing is saved to a jar here. */
async function matchOne(job: Job, id: string): Promise<boolean> {
  const sql = getSql();
  const [m] = await sql<{ shop: string | null; sent_on: string; amount_local: string; currency: string; facts: { items: { name: string }[] }; purchase_id: string | null }[]>`
    SELECT shop, sent_on::text, amount_local::text, currency, facts, purchase_id FROM gmail_messages WHERE user_id = ${job.user_id}::uuid AND message_id = ${id} AND read_state = 'read' AND amount_local > 0 AND category <> 'private'`;
  const [rules] = await sql<Rules[]>`SELECT rate_bps, fallback_asset, split_maker, split_behind, split_materials FROM rules WHERE user_id = ${job.user_id}::uuid`;
  const skip = async (ok: boolean) => { await settleItem(job.id, id, 0n, ok, async () => {}); return ok; };
  if (!m || !rules || !m.facts?.items?.length) return skip(false);
  if (m.purchase_id) return skip(true);
  const pid = newId();
  await sql.begin(async (tx) => {
    await tx`UPDATE purchases SET gmail_message_id = NULL WHERE user_id = ${job.user_id}::uuid AND gmail_message_id = ${id} AND status IN ('deleted', 'read_failed', 'reading')`;
    await tx`INSERT INTO purchases (id, user_id, source, status, gmail_message_id, created_at, updated_at) VALUES (${pid}::uuid, ${job.user_id}::uuid, 'gmail', 'reading', ${id}, now(), now())`;
  });
  const items = m.facts.items as Parameters<typeof analysePurchase>[3]['items'];
  const out = await analysePurchase(pid, job.user_id, rules, { merchant: m.shop, date: m.sent_on, currency: m.currency, total: m.amount_local, items }, 1);
  const runs = await sql<{ n: string }[]>`UPDATE ai_runs SET job_id = ${job.id}::uuid, user_id = ${job.user_id}::uuid WHERE purchase_id = ${pid}::uuid RETURNING COALESCE(cost_usd6, 0)::text AS n`;
  const cost = runs.reduce((n, r) => n + BigInt(r.n), 0n);
  const ok = out.status !== 'read_failed' && out.status !== 'needs_details';
  const saved = ok && (await settleItem(job.id, id, cost, true, async (tx) => { await tx`UPDATE gmail_messages SET purchase_id = ${pid}::uuid, status = 'matched' WHERE user_id = ${job.user_id}::uuid AND message_id = ${id}`; }, unitsFor('match', items.length)));
  if (!saved) await sql`DELETE FROM purchases WHERE id = ${pid}::uuid AND status <> 'saved'`;
  return ok || skip(false);
}

async function explainOne(job: Job): Promise<boolean> {
  const { body, costUsd6 } = await explain(job.user_id, job.from_on!, job.to_on!, job.id);
  await settleItem(job.id, 'note', costUsd6, true, async (tx) => { await tx`INSERT INTO insight_notes (id, user_id, from_on, to_on, body) VALUES (${newId()}::uuid, ${job.user_id}::uuid, ${job.from_on}, ${job.to_on}, ${tx.json(body as never)})`; });
  return true;
}

/** Safe to call twice or after a restart: one worker holds the lease, and finished items are never read or charged again. */
export async function runJob(id: string): Promise<void> {
  const sql = getSql();
  const [job] = await sql<Job[]>`UPDATE ai_jobs SET lease_until = now() + interval '4 minutes' WHERE id = ${id}::uuid AND status = 'running' AND (lease_until IS NULL OR lease_until < now())
    RETURNING id, user_id, kind, message_ids, from_on::text, to_on::text, total`;
  if (!job) return;
  const todo = job.kind === 'explain' ? ['note'] : [...job.message_ids];
  let bad = 0, stopped = false;
  const worker = async () => {
    for (let item = todo.shift(); item !== undefined && !stopped; item = todo.shift()) {
      const [live] = await sql`SELECT 1 FROM ai_jobs WHERE id = ${id}::uuid AND status = 'running'`;
      if (!live) { stopped = true; return; }
      try {
        const ok = await (job.kind === 'read' ? readOne(job, item) : job.kind === 'match' ? matchOne(job, item) : explainOne(job));
        bad = ok ? 0 : bad + 1;
      } catch (e) {
        bad++;
        console.error('ai job item failed', id, (e as { status?: number }).status ?? (e as ApiError).code ?? (e as Error).name); // never the message: it can quote the email
        await settleItem(id, item, 0n, false, async (tx) => { if (job.kind === 'read') await tx`UPDATE gmail_messages SET read_state = 'failed', check_reason = 'busy' WHERE user_id = ${job.user_id}::uuid AND message_id = ${item!}`; }).catch(() => {});
        if (e instanceof ApiError && e.code === 'GMAIL_REVOKED') stopped = true;
      }
      if (bad >= 5) stopped = true; // the AI or Gmail is down: give the rest of the money back
    }
  };
  await Promise.all(Array.from({ length: job.kind === 'read' ? 4 : 2 }, worker));
  await endJob(id, stopped || bad >= job.total ? 'failed' : 'done');
}

/** Picks up runs and jobs whose server went away. */
export async function resumeGmail(): Promise<void> {
  const sql = getSql();
  for (const r of await sql<{ id: string }[]>`SELECT id FROM gmail_runs WHERE status = 'running' AND (lease_until IS NULL OR lease_until < now()) LIMIT 5`) await runFetch(r.id);
  for (const j of await sql<{ id: string }[]>`SELECT id FROM ai_jobs WHERE status = 'running' AND (lease_until IS NULL OR lease_until < now()) LIMIT 5`) await runJob(j.id);
}
let busy = false;
export function startGmailWorker(): void {
  const tick = async () => {
    if (busy || !recentlyActive()) return; // lets the database sleep when nobody is around
    busy = true;
    try { await resumeGmail(); } catch (e) { console.error('gmail worker failed', (e as Error).name); } finally { busy = false; }
  };
  setTimeout(tick, 5_000).unref();
  setInterval(tick, 60_000).unref();
}

/** "Fetch new invoices" (docs/22 § Flow, Find): looks through headers only, uses no AI and costs the user nothing. Each press is one row of history. */
import { getSql } from '../../db/client.js';
import { ApiError } from '../../shared/errors.js';
import { newId } from '../ids.js';
import { envelope, searchQuery } from './email.js';
import { listMessages, messageHeaders } from './google.js';

const DAY = 86_400_000;
export type Run = { id: string; user_id: string; kind: 'first' | 'new' | 'older'; from_at: Date; to_at: Date; status: 'running' | 'done' | 'stopped' | 'failed'; page_token: string | null; checked: number; found: number; error: string | null; started_at: Date; finished_at: Date | null };
export const runJson = (r: Run) => ({
  id: r.id, kind: r.kind, status: r.status, from: r.from_at.toISOString(), to: r.to_at.toISOString(), checked: r.checked, found: r.found,
  startedAt: r.started_at.toISOString(), ...(r.finished_at ? { finishedAt: r.finished_at.toISOString() } : {}), ...(r.error ? { error: r.error } : {}),
});

const monthsAgo = (n: number, now: Date) => { const d = new Date(now); d.setUTCMonth(d.getUTCMonth() - n); return d; };
/** Which dates to look at. New mail continues from the last finished run; a longer choice looks further back. Pure. */
export function windowFor(runs: Pick<Run, 'status' | 'from_at' | 'to_at'>[], months: number | undefined, now: Date): { kind: Run['kind']; from: Date; to: Date } {
  const done = runs.filter((r) => r.status === 'done');
  const want = months === undefined ? null : monthsAgo(months, now);
  if (!done.length) return { kind: 'first', from: want ?? runs[0]?.from_at ?? monthsAgo(3, now), to: now };
  const first = new Date(Math.min(...done.map((r) => r.from_at.getTime()))), last = new Date(Math.max(...done.map((r) => r.to_at.getTime())));
  if (want && want.getTime() < first.getTime() - DAY) return { kind: 'older', from: want, to: first };
  return { kind: 'new', from: new Date(last.getTime() - DAY), to: now }; // a day's overlap catches mail Gmail filed late; known messages are skipped
}

export async function startFetch(userId: string, months?: number): Promise<Run> {
  const sql = getSql();
  const [conn] = await sql<{ state: string }[]>`SELECT state FROM gmail_connections WHERE user_id = ${userId}::uuid`;
  if (!conn) throw new ApiError('VALIDATION', { reason: 'gmail_not_connected' });
  if (conn.state === 'revoked') throw new ApiError('GMAIL_REVOKED');
  const runs = await sql<Run[]>`SELECT * FROM gmail_runs WHERE user_id = ${userId}::uuid ORDER BY started_at DESC`;
  const live = runs.find((r) => r.status === 'running');
  if (live) return live;
  if (runs[0] && Date.now() - runs[0].started_at.getTime() < 10_000 && runs[0].status === 'done') return runs[0]; // a double press
  const w = windowFor(runs, months, new Date());
  const [run] = await sql<Run[]>`INSERT INTO gmail_runs (id, user_id, kind, from_at, to_at) VALUES (${newId()}::uuid, ${userId}::uuid, ${w.kind}, ${w.from}, ${w.to}) ON CONFLICT DO NOTHING RETURNING *`;
  if (!run) return (await sql<Run[]>`SELECT * FROM gmail_runs WHERE user_id = ${userId}::uuid ORDER BY started_at DESC LIMIT 1`)[0]!;
  setImmediate(() => void runFetch(run.id));
  return run;
}
export async function stopFetch(userId: string): Promise<void> {
  await getSql()`UPDATE gmail_runs SET status = 'stopped', finished_at = now() WHERE user_id = ${userId}::uuid AND status = 'running'`;
}

const PACE_MS = 220; // a header read is 20 of the 6,000 units a person gets each minute
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, process.env.VITEST ? 0 : ms));

/** Works through one run a page at a time. Safe to call twice or after a restart: a lease keeps one worker on it and it continues from the last finished page. */
export async function runFetch(id: string): Promise<void> {
  const sql = getSql();
  const [run] = await sql<Run[]>`UPDATE gmail_runs SET lease_until = now() + interval '3 minutes' WHERE id = ${id}::uuid AND status = 'running' AND (lease_until IS NULL OR lease_until < now()) RETURNING *`;
  if (!run) return;
  try {
    // Shops share mail services' domains, so a sender is the domain and the name together.
    const key = (domain: string | null, name: string | null) => `${domain ?? ''}\n${name ?? ''}`;
    const said = await sql<{ d: string | null; n: string | null; hidden: boolean }[]>`SELECT sender_domain AS d, sender_name AS n, bool_or(check_reason = 'hidden_sender') AS hidden FROM gmail_messages
      WHERE user_id = ${run.user_id}::uuid AND check_reason IN ('hidden_sender', 'kept') GROUP BY 1, 2`;
    const choice = new Map(said.map((s) => [key(s.d, s.n), s.hidden]));
    let page = run.page_token;
    do {
      const list = await listMessages(run.user_id, searchQuery(run.from_at, run.to_at), page);
      const ids = (list?.messages ?? []).map((m) => m.id).filter((x) => /^[\w-]{1,64}$/.test(x));
      const known = new Set((await sql<{ message_id: string }[]>`SELECT message_id FROM gmail_messages WHERE user_id = ${run.user_id}::uuid AND message_id = ANY(${ids})`).map((r) => r.message_id));
      const fresh = ids.filter((x) => !known.has(x));
      // shortcut: a restart inside a page counts that page's emails again in "checked"; keep a per-page offset if that number ever matters.
      const count = async (checked: number, found: number) => (await sql`UPDATE gmail_runs SET checked = checked + ${checked}, found = found + ${found}, lease_until = now() + interval '3 minutes' WHERE id = ${id}::uuid AND status = 'running' RETURNING 1`).length > 0;
      if (!(await count(ids.length - fresh.length, 0))) return; // stopped or disconnected
      for (let i = 0; i < fresh.length; i += 5) {
        let found = 0;
        const batch = await Promise.all(fresh.slice(i, i + 5).map((x) => messageHeaders(run.user_id, x)));
        for (const m of batch) {
          const e = m && envelope(m);
          if (!e?.docType) continue;
          const hidden = choice.get(key(e.domain, e.shop)), why = hidden ? 'hidden_sender' : hidden === false ? null : e.skip; // the user's word beats ours
          const added = await sql`INSERT INTO gmail_messages (user_id, message_id, sender_domain, sender_name, sender_ok, doc_type, sent_at, sent_on, status, read_state, check_reason)
            SELECT ${run.user_id}::uuid, ${m!.id}, ${e.domain}, ${e.shop}, ${e.genuine}, ${e.docType}, ${e.sentAt}, ${e.sentAt.toISOString().slice(0, 10)}::date, 'new', ${why ? 'ignored' : 'found'}, ${why}
            WHERE EXISTS (SELECT 1 FROM gmail_connections WHERE user_id = ${run.user_id}::uuid) ON CONFLICT DO NOTHING RETURNING 1`;
          if (!why) found += added.length;
        }
        if (!(await count(batch.length, found))) return;
        await wait(PACE_MS * batch.length);
      }
      page = list?.nextPageToken ?? null;
      const still = await sql`UPDATE gmail_runs SET page_token = ${page}, lease_until = now() + interval '3 minutes' WHERE id = ${id}::uuid AND status = 'running' RETURNING 1`;
      if (!still.length) return; // stopped or disconnected
    } while (page);
    await sql.begin(async (tx) => {
      const ended = await tx`UPDATE gmail_runs SET status = 'done', finished_at = now(), lease_until = NULL WHERE id = ${id}::uuid AND status = 'running' RETURNING 1`;
      if (ended.length) await tx`UPDATE gmail_connections SET last_scan_at = now() WHERE user_id = ${run.user_id}::uuid`;
    });
  } catch (e) {
    const code = e instanceof ApiError ? (e.code === 'GMAIL_REVOKED' ? 'revoked' : 'google_busy') : 'ours';
    if (code === 'ours') console.error('gmail fetch failed', id, (e as Error).name);
    await sql`UPDATE gmail_runs SET status = 'failed', error = ${code}, finished_at = now(), lease_until = NULL WHERE id = ${id}::uuid AND status = 'running'`.catch(() => {});
  }
}

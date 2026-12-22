/** Asks X about follows, likes, reposts and replies, as our own X account (docs/20 § X checks). */
import type { XAction } from './config.js';
import { X_HOST, xState, xToken } from './x-auth.js';

/** Last failure, for the admin page. Never holds a token: only the status and path. */
export let xLastError: { at: string; message: string } | null = null;
export const forgetXError = () => { xLastError = null; };

type Row = { id: string; username?: string; author_id?: string; connection_status?: string[] };
type Page = { data?: Row[] | Row; errors?: unknown };
async function get(path: string, query: Record<string, string> = {}): Promise<Page> {
  const qs = Object.entries(query).map(([a, b]) => `${a}=${encodeURIComponent(b)}`).join('&');
  const ask = (token: string) => fetch(`${X_HOST}${path}${qs ? `?${qs}` : ''}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
  try {
    const token = await xToken();
    let r = await ask(token);
    if (r.status === 401) r = await ask(await xToken(token)); // ended early: renew once
    if (!r.ok) throw new Error(`X answered ${r.status} for ${path.replace(/\d{5,}/g, ':id')}`);
    xLastError = null;
    return (await r.json()) as Page;
  } catch (e) {
    xLastError = { at: new Date().toISOString(), message: (e as Error).message.slice(0, 160) };
    throw e;
  }
}
const list = (p: Page): Row[] => (Array.isArray(p.data) ? p.data : []);

const accounts = new Map<string, Row>(); // path → account; ids never change
async function account(path: string): Promise<Row> {
  const hit = accounts.get(path);
  if (hit) return hit;
  const d = (await get(path)).data;
  if (!d || Array.isArray(d)) throw new Error('X page not found');
  accounts.set(path, d);
  return d;
}

/** `did`: seen on X. `no`: X answered and it isn't there. In neither: X can't say, so a person looks. */
export type Seen = { did: Set<string>; no: Set<string> };
const chunks = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** Which of `wanted` (X user ids) did it (docs/20 § X checks). */
export async function whoDid(action: XAction | 'follow', target: string, wanted: Set<string>): Promise<Seen> {
  const out: Seen = { did: new Set(), no: new Set() };
  const ids = [...wanted];
  if (action === 'follow' && (await xState()).account?.toLowerCase() === target.toLowerCase()) {
    for (const part of chunks(ids, 100)) {
      for (const u of list(await get('/2/users', { ids: part.join(','), 'user.fields': 'connection_status' }))) {
        if (u.connection_status?.includes('followed_by')) out.did.add(u.id);
        else if (u.connection_status) out.no.add(u.id); // field missing: X didn't say
      }
    }
    return out;
  }
  if (action === 'reply') {
    // Asks for these people only: X bills per post returned. Its query limit is 512 characters, which fits 14 ids.
    for (const part of chunks(ids, 14)) {
      for (const t of list(await get('/2/tweets/search/recent', { query: `in_reply_to_tweet_id:${target} (${part.map((i) => `from:${i}`).join(' OR ')})`, max_results: '100', 'tweet.fields': 'author_id' }))) if (t.author_id && wanted.has(t.author_id)) out.did.add(t.author_id);
    }
    for (const i of ids) if (!out.did.has(i)) out.no.add(i);
    return out;
  }
  // Newest 100. A full or an empty list proves nothing about who is missing (X hides some lists and caps likes at 100).
  const path = action === 'follow' ? `/2/users/${(await account(`/2/users/by/username/${target}`)).id}/followers` : action === 'like' ? `/2/tweets/${target}/liking_users` : `/2/tweets/${target}/retweeted_by`;
  const rows = list(await get(path, { max_results: '100' }));
  for (const r of rows) if (wanted.has(r.id)) out.did.add(r.id);
  if (rows.length > 0 && rows.length < 100) for (const i of ids) if (!out.did.has(i)) out.no.add(i);
  return out;
}

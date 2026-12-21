/** Reads X lists to check follows, likes, reposts and replies (docs/20 § X checks). Signed as the owner's own X app (OAuth 1.0a). */
import { createHmac, randomBytes } from 'node:crypto';
import type { XAction } from './config.js';

const HOST = 'https://api.x.com';
const PAGES = 3; // X bills per item read, so stop here and let a person look
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

const keys = () => {
  const { X_API_KEY: ck, X_API_SECRET: cs, X_ACCESS_TOKEN: at, X_ACCESS_SECRET: as } = process.env;
  return ck && cs && at && as ? { ck, cs, at, as } : null;
};
export const xConfigured = () => keys() !== null;
/** Last failure, for the admin page. Never holds a key: only the status and path. */
export let xLastError: { at: string; message: string } | null = null;

export function oauthHeader(method: string, url: string, query: Record<string, string>, k: NonNullable<ReturnType<typeof keys>>, nonce = randomBytes(16).toString('hex'), ts = Math.floor(Date.now() / 1000)): string {
  const o: Record<string, string> = { oauth_consumer_key: k.ck, oauth_nonce: nonce, oauth_signature_method: 'HMAC-SHA1', oauth_timestamp: String(ts), oauth_token: k.at, oauth_version: '1.0' };
  const params = Object.entries({ ...query, ...o }).map(([a, b]) => [enc(a), enc(b)] as const).sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1)).map((p) => p.join('=')).join('&');
  const sig = createHmac('sha1', `${enc(k.cs)}&${enc(k.as)}`).update(`${method}&${enc(url)}&${enc(params)}`).digest('base64');
  return `OAuth ${Object.entries({ ...o, oauth_signature: sig }).map(([a, b]) => `${enc(a)}="${enc(b)}"`).join(', ')}`;
}

type Page = { data?: { id: string; author_id?: string }[] | { id: string }; meta?: { next_token?: string } };
async function get(path: string, query: Record<string, string> = {}): Promise<Page> {
  const k = keys();
  if (!k) throw new Error('X keys not set');
  const url = HOST + path;
  try {
    const qs = Object.entries(query).map(([a, b]) => `${enc(a)}=${enc(b)}`).join('&');
    const r = await fetch(qs ? `${url}?${qs}` : url, { headers: { authorization: oauthHeader('GET', url, query, k) }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`X answered ${r.status} for ${path.replace(/\d{5,}/g, ':id')}`);
    xLastError = null;
    return (await r.json()) as Page;
  } catch (e) {
    xLastError = { at: new Date().toISOString(), message: (e as Error).message.slice(0, 160) };
    throw e;
  }
}

const pageIds = new Map<string, string>(); // our handle → X id; it never changes
async function userId(handle: string): Promise<string> {
  const hit = pageIds.get(handle.toLowerCase());
  if (hit) return hit;
  const d = (await get(`/2/users/by/username/${handle}`)).data;
  if (!d || Array.isArray(d)) throw new Error('X page not found');
  pageIds.set(handle.toLowerCase(), d.id);
  return d.id;
}

/** Which of `wanted` (X user ids) did it. One list answers everyone waiting on the same post or page. */
export async function whoDid(action: XAction | 'follow', target: string, wanted: Set<string>): Promise<Set<string>> {
  const path = action === 'follow' ? `/2/users/${await userId(target)}/followers` : action === 'like' ? `/2/tweets/${target}/liking_users` : action === 'repost' ? `/2/tweets/${target}/retweeted_by` : '/2/tweets/search/recent';
  const query: Record<string, string> = { max_results: '100', ...(action === 'reply' ? { query: `conversation_id:${target} is:reply`, 'tweet.fields': 'author_id' } : {}) };
  const found = new Set<string>();
  for (let i = 0; i < PAGES && found.size < wanted.size; i++) {
    const p = await get(path, query);
    for (const row of Array.isArray(p.data) ? p.data : []) {
      const id = action === 'reply' ? row.author_id : row.id;
      if (id && wanted.has(id)) found.add(id);
    }
    if (!p.meta?.next_token) break;
    query[action === 'reply' ? 'next_token' : 'pagination_token'] = p.meta.next_token;
  }
  return found;
}

/** Our own X account's sign-in (OAuth 2.0 with PKCE), used by the reward checks (docs/20 § X checks). */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { getSql } from '../../db/client.js';
import { ApiError } from '../../shared/errors.js';

export const X_HOST = 'https://api.x.com';
const SCOPES = 'tweet.read users.read follows.read like.read offline.access'; // read-only, and stay signed in
const SIGN_IN_MS = 10 * 60_000;

const encKey = () => { const k = Buffer.from(process.env.TOKEN_ENC_KEY ?? '', 'base64'); return k.length === 32 ? k : null; };
/** Settings the server still needs, by name. */
export const xMissing = (): string[] => [...['X_CLIENT_ID', 'X_CLIENT_SECRET'].filter((k) => !process.env[k]), ...(encKey() ? [] : ['TOKEN_ENC_KEY'])];

/** AES-256-GCM: 12-byte nonce, 16-byte tag, then the text. */
export function seal(text: string): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', encKey()!, iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}
/** null when it was changed or sealed with another key. */
export function unseal(sealed: string): string | null {
  try {
    const b = Buffer.from(sealed, 'base64url'), d = createDecipheriv('aes-256-gcm', encKey()!, b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { return null; }
}

type Tokens = { access: string; refresh: string; expiresAt: Date };
/** null: X says this code or token is no longer good. Anything else that goes wrong throws, and can be tried again. */
async function tokens(form: Record<string, string>): Promise<Tokens | null> {
  const basic = Buffer.from(`${encodeURIComponent(process.env.X_CLIENT_ID!)}:${encodeURIComponent(process.env.X_CLIENT_SECRET!)}`).toString('base64');
  const r = await fetch(`${X_HOST}/2/oauth2/token`, { method: 'POST', headers: { authorization: `Basic ${basic}`, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(10_000) });
  const b = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
  if (r.status === 400 && (b.error === 'invalid_grant' || b.error === 'invalid_request')) return null;
  if (!r.ok || !b.access_token || !b.refresh_token) throw new Error(r.status === 401 ? 'X refused the Client ID or Client Secret' : `X answered ${r.status} for sign-in`);
  return { access: b.access_token, refresh: b.refresh_token, expiresAt: new Date(Date.now() + (b.expires_in ?? 7200) * 1000) };
}

type Row = { username: string; access_sealed: string; refresh_sealed: string; expires_at: Date; broken_at: Date | null };
const row = async () => (await getSql()<Row[]>`SELECT * FROM reward_x_connection WHERE id = 1`)[0];
export type XState = { missing: string[]; account: string | null; broken: boolean };
export async function xState(): Promise<XState> {
  const r = await row();
  return { missing: xMissing(), account: r?.username ?? null, broken: !!r?.broken_at };
}
/** Can we ask X by ourselves right now? If not, a person reviews. */
export const xConfigured = async (): Promise<boolean> => { if (xMissing().length) return false; const r = await row(); return !!r && !r.broken_at; };

/** A working access token, renewed when needed. `refused`: X just said no to this one. */
export async function xToken(refused?: string): Promise<string> {
  if (xMissing().length) throw new Error('X is not set up');
  const good = (r: Row) => { const t = r.expires_at.getTime() > Date.now() + 60_000 ? unseal(r.access_sealed) : null; return t !== refused ? t : null; };
  const now = await row();
  const have = now && !now.broken_at && good(now);
  if (have) return have;
  // A renewal token works once, so two servers must never renew at the same time: the second waits, then uses the first one's.
  const t = await getSql().begin(async (tx) => {
    const [r] = await tx<Row[]>`SELECT * FROM reward_x_connection WHERE id = 1 FOR UPDATE`;
    if (!r || r.broken_at) return null;
    const theirs = good(r);
    if (theirs) return theirs;
    const refresh = unseal(r.refresh_sealed);
    const n = refresh && (await tokens({ grant_type: 'refresh_token', refresh_token: refresh }));
    if (!n) { await tx`UPDATE reward_x_connection SET broken_at = now() WHERE id = 1`; return null; }
    await tx`UPDATE reward_x_connection SET access_sealed = ${seal(n.access)}, refresh_sealed = ${seal(n.refresh)}, expires_at = ${n.expiresAt} WHERE id = 1`;
    return n.access;
  });
  if (!t) throw new Error('Our X sign-in ended. Connect X again');
  return t;
}

const again = (message: string) => new ApiError('VALIDATION', { issues: [{ message }] });
/** Where to send the admin. Everything the way back needs travels sealed inside `state`, so nothing is stored. */
export function connectUrl(admin: string, redirectUri: string): string {
  const missing = xMissing();
  if (missing.length) throw again(`Set ${missing.join(', ')} on the server first`);
  const verifier = randomBytes(32).toString('base64url');
  const q = {
    response_type: 'code', client_id: process.env.X_CLIENT_ID!, redirect_uri: redirectUri, scope: SCOPES,
    state: seal(JSON.stringify({ admin: createHash('sha256').update(admin).digest('base64url'), redirectUri, verifier, at: Date.now() })),
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  };
  return `https://x.com/i/oauth2/authorize?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}
export async function finishConnect(admin: string, code: string, state: string): Promise<string> {
  const plain = xMissing().length ? null : unseal(state);
  const s = plain?.startsWith('{') ? (JSON.parse(plain) as { admin: string; redirectUri: string; verifier: string; at: number }) : null;
  if (!s || s.admin !== createHash('sha256').update(admin).digest('base64url') || Date.now() - s.at > SIGN_IN_MS) throw again('That X sign-in is too old. Connect again.');
  let t: Tokens | null, me: { id: string; username: string } | undefined;
  try {
    t = await tokens({ grant_type: 'authorization_code', code, redirect_uri: s.redirectUri, code_verifier: s.verifier });
    if (t) {
      const r = await fetch(`${X_HOST}/2/users/me`, { headers: { authorization: `Bearer ${t.access}` }, signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error(`X signed you in but answered ${r.status} when we asked whose account it is${r.status === 402 || r.status === 403 ? '. Check the app has credits' : ''}`);
      me = ((await r.json()) as { data?: { id: string; username: string } }).data;
    }
  } catch (e) { throw again((e as Error).name === 'TimeoutError' ? "X didn't answer. Connect again." : (e as Error).message); }
  if (!t || !me) throw again("X didn't accept that sign-in. Connect again.");
  const sql = getSql();
  await sql`INSERT INTO reward_x_connection (id, x_id, username, access_sealed, refresh_sealed, expires_at) VALUES (1, ${me.id}, ${me.username}, ${seal(t.access)}, ${seal(t.refresh)}, ${t.expiresAt})
    ON CONFLICT (id) DO UPDATE SET x_id = excluded.x_id, username = excluded.username, access_sealed = excluded.access_sealed, refresh_sealed = excluded.refresh_sealed, expires_at = excluded.expires_at, connected_at = now(), broken_at = NULL`;
  return me.username;
}

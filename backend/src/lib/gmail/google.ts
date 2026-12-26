/** Google sign-in for Gmail and the four Gmail calls we make. Read-only scope; nothing here logs a response. */
import { createHash, randomBytes } from 'node:crypto';
import { getSql } from '../../db/client.js';
import { ApiError } from '../../shared/errors.js';
import { envFlag } from '../env.js';
import { seal, unseal } from '../rewards/x-auth.js';
import { lockToken, openToken, vaultMissing } from './vault.js';

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const SIGN_IN_MS = 10 * 60_000;

export const gmailMissing = () => [...['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].filter((k) => !process.env[k]), ...vaultMissing()];
export const gmailEnabled = () => envFlag('GMAIL_ENABLED', false) && !gmailMissing().length;
export function requireGmail() { if (!gmailEnabled()) throw new ApiError('GMAIL_DISABLED'); }

const redirectUri = () => process.env.GOOGLE_REDIRECT_URI || (process.env.NODE_ENV === 'production' ? 'https://app.ownback.tech/api/gmail/callback' : 'http://localhost:3000/api/gmail/callback');
type State = { user: string; verifier: string; client: 'web' | 'native'; at: number };

/** Everything the way back needs travels sealed inside `state`, so nothing is stored and nobody else can finish it. */
export function connectUrl(userId: string, client: 'web' | 'native', emailHint?: string | null): string {
  const verifier = randomBytes(32).toString('base64url');
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(), response_type: 'code', scope: `openid email ${GMAIL_SCOPE}`,
    access_type: 'offline', prompt: 'consent', state: seal(JSON.stringify({ user: userId, verifier, client, at: Date.now() } satisfies State)),
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...(emailHint ? { login_hint: emailHint } : {}),
  })}`;
}
export function readState(sealed: string): State | null {
  const plain = gmailMissing().length ? null : unseal(sealed);
  if (!plain?.startsWith('{')) return null;
  const s = JSON.parse(plain) as State;
  return s.verifier && Date.now() - s.at < SIGN_IN_MS ? s : null;
}

type TokenReply = { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; id_token?: string; error?: string };
async function tokenCall(form: Record<string, string>): Promise<TokenReply> {
  const r = await fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams({ ...form, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET! }), signal: AbortSignal.timeout(10_000) }).catch(() => null);
  const b = ((await r?.json().catch(() => ({}))) ?? {}) as TokenReply;
  if (r?.status === 400 && b.error === 'invalid_grant') return b;
  if (!r?.ok || !b.access_token) throw new ApiError('UPSTREAM', { reason: 'google_token' });
  return b;
}

/** Best effort: a token Google already forgot is as good as revoked. */
export async function revoke(refresh: string): Promise<void> {
  await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: refresh }), signal: AbortSignal.timeout(10_000) }).catch(() => {});
}

const access = new Map<string, { token: string; until: number }>();

/** The signed-in user brings back Google's code. Only the user who started may finish, or someone could attach a stranger's Gmail to their own account. */
export async function finishConnect(userId: string, code: string, state: string): Promise<{ email: string; sub: string }> {
  const s = readState(state);
  if (!s || s.user !== userId) throw new ApiError('VALIDATION', { reason: 'gmail_state' });
  const t = await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: s.verifier });
  if (t.error) throw new ApiError('VALIDATION', { reason: 'gmail_state' });
  // The id_token came straight from Google over TLS, so its claims need no signature check here.
  let id: { sub?: string; email?: string; aud?: string } = {};
  try { id = JSON.parse(Buffer.from(t.id_token?.split('.')[1] ?? '', 'base64url').toString()); } catch { /* refused below */ }
  if (!(t.scope ?? '').split(' ').includes(GMAIL_SCOPE)) { await revoke(t.refresh_token ?? t.access_token!); throw new ApiError('VALIDATION', { reason: 'gmail_scope' }); }
  if (!t.refresh_token || !id.sub || !id.email || id.aud !== process.env.GOOGLE_CLIENT_ID) throw new ApiError('UPSTREAM', { reason: 'google_token' });
  const locked = await lockToken(userId, t.refresh_token);
  const sql = getSql();
  await sql.begin(async (tx) => {
    const [old] = await tx<{ google_sub: string }[]>`SELECT google_sub FROM gmail_connections WHERE user_id = ${userId}::uuid FOR UPDATE`;
    if (old && old.google_sub !== id.sub) { // another mailbox: its window starts afresh, and unread rows can't be opened with the new sign-in
      await tx`DELETE FROM gmail_messages WHERE user_id = ${userId}::uuid AND read_state IN ('found', 'queued', 'failed', 'ignored')`;
      await tx`DELETE FROM gmail_runs WHERE user_id = ${userId}::uuid`;
    }
    await tx`INSERT INTO gmail_connections (user_id, google_sub, email, scopes, refresh_token_enc, state) VALUES (${userId}::uuid, ${id.sub!}, ${id.email!}, ${[GMAIL_SCOPE]}, ${locked}, 'caught_up')
      ON CONFLICT (user_id) DO UPDATE SET google_sub = excluded.google_sub, email = excluded.email, scopes = excluded.scopes, refresh_token_enc = excluded.refresh_token_enc, state = 'caught_up', connected_at = now()`;
  });
  access.set(userId, { token: t.access_token!, until: Date.now() + ((t.expires_in ?? 3600) - 120) * 1000 });
  return { email: id.email, sub: id.sub };
}

async function markRevoked(userId: string): Promise<never> {
  access.delete(userId);
  await getSql()`UPDATE gmail_connections SET state = 'revoked', refresh_token_enc = NULL WHERE user_id = ${userId}::uuid`;
  throw new ApiError('GMAIL_REVOKED');
}
async function accessToken(userId: string): Promise<string> {
  const have = access.get(userId);
  if (have && have.until > Date.now()) return have.token;
  const [r] = await getSql()<{ refresh_token_enc: Uint8Array | null }[]>`SELECT refresh_token_enc FROM gmail_connections WHERE user_id = ${userId}::uuid AND state <> 'revoked'`;
  const refresh = r?.refresh_token_enc ? await openToken(userId, r.refresh_token_enc) : null;
  if (!refresh) return markRevoked(userId);
  const t = await tokenCall({ grant_type: 'refresh_token', refresh_token: refresh });
  if (t.error) return markRevoked(userId);
  access.set(userId, { token: t.access_token!, until: Date.now() + ((t.expires_in ?? 3600) - 120) * 1000 });
  return t.access_token!;
}

/** Revokes at Google first, then forgets the token. Used by Disconnect and by account deletion. */
export async function disconnect(userId: string): Promise<void> {
  const sql = getSql();
  const [r] = await sql<{ refresh_token_enc: Uint8Array | null }[]>`SELECT refresh_token_enc FROM gmail_connections WHERE user_id = ${userId}::uuid`;
  const refresh = r?.refresh_token_enc ? await openToken(userId, r.refresh_token_enc).catch(() => null) : null;
  if (refresh) await revoke(refresh);
  access.delete(userId);
  await sql`DELETE FROM gmail_connections WHERE user_id = ${userId}::uuid`;
}

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, process.env.VITEST ? 1 : ms));
/** One GET. Google asks us to slow down with 429 or a rate-limit 403; both are retried with growing pauses. null = the message is gone. */
async function get<T>(userId: string, path: string): Promise<T | null> {
  for (let i = 0; ; i++) {
    const r = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${await accessToken(userId)}` }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (r?.ok) return (await r.json()) as T;
    if (r?.status === 404) return null;
    if (r?.status === 401) { access.delete(userId); if (i >= 1) return markRevoked(userId); continue; }
    const why = r?.status === 403 ? await r.text().catch(() => '') : '';
    if (r?.status === 403 && !/rateLimitExceeded|quotaExceeded|RATE_LIMIT/i.test(why)) throw new ApiError('UPSTREAM', { reason: 'gmail_403' });
    if (r && r.status !== 403 && r.status !== 429 && r.status < 500) throw new ApiError('UPSTREAM', { reason: `gmail_${r.status}` });
    if (i >= 5) throw new ApiError('UPSTREAM', { reason: 'gmail_busy' });
    await wait(1_000 * 2 ** i + Math.random() * 500);
  }
}

export type Header = { name: string; value: string };
export type Part = { mimeType?: string; filename?: string; headers?: Header[]; body?: { size?: number; data?: string; attachmentId?: string }; parts?: Part[] };
export type Message = { id: string; labelIds?: string[]; internalDate?: string; payload?: Part };
export const listMessages = (userId: string, q: string, pageToken?: string | null) =>
  get<{ messages?: { id: string }[]; nextPageToken?: string }>(userId, `/messages?${new URLSearchParams({ q, maxResults: '100', ...(pageToken ? { pageToken } : {}) })}`);
export const messageHeaders = (userId: string, id: string) => get<Message>(userId, `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Authentication-Results&metadataHeaders=List-Unsubscribe&metadataHeaders=List-Id&metadataHeaders=Precedence`);
export const fullMessage = (userId: string, id: string) => get<Message>(userId, `/messages/${id}?format=full`);
export const attachment = async (userId: string, id: string, att: string) => { const r = await get<{ data?: string }>(userId, `/messages/${id}/attachments/${encodeURIComponent(att)}`); return r?.data ? Buffer.from(r.data, 'base64url') : null; };

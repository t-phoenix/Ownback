/** What we ask X and how we read its answers (docs/20 § X checks). X itself is faked at fetch. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSql } from '../src/db/client.js';
import { campaigns } from '../src/lib/rewards/view.js';
import { checkX, claimCampaign, linkX } from '../src/lib/rewards/earn.js';
import { whoDid } from '../src/lib/rewards/x-api.js';
import { connectUrl, finishConnect, seal, unseal, xState, xToken } from '../src/lib/rewards/x-auth.js';
import { addUser, testDb } from './helpers/db.js';

const env = { ...process.env };
Object.assign(process.env, { REWARDS_ENABLED: '1', SESSION_SECRET: 'test', X_CLIENT_ID: 'client', X_CLIENT_SECRET: 'secret', TOKEN_ENC_KEY: Buffer.alloc(32, 7).toString('base64') });
let stop: () => Promise<void>;
let asked: URL[] = [], forms: URLSearchParams[] = [], bearer: (string | null)[] = [];
let answer: (u: URL) => unknown = () => ({});
/** X's own rules: a renewal token works once, and only the newest access token is accepted. */
let live = { access: '', refresh: '' }, n = 0, tokenError: [number, string] | null = null;
const realFetch = globalThis.fetch;
vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
  const u = new URL(url);
  if (u.hostname !== 'api.x.com') return realFetch(url, init);
  if (u.pathname === '/2/oauth2/token') {
    const f = new URLSearchParams(init!.body as string); forms.push(f);
    await new Promise((r) => setTimeout(r, 20));
    if (tokenError) return Response.json({ error: tokenError[1] }, { status: tokenError[0] });
    if (f.get('grant_type') === 'refresh_token' ? f.get('refresh_token') !== live.refresh : f.get('code') !== 'good') return Response.json({ error: 'invalid_request' }, { status: 400 });
    n += 1; live = { access: `access-${n}`, refresh: `refresh-${n}` };
    return Response.json({ access_token: live.access, refresh_token: live.refresh, expires_in: 7200 });
  }
  asked.push(u);
  const auth = new Headers(init!.headers).get('authorization'); bearer.push(auth);
  if (auth !== `Bearer ${live.access}`) return Response.json({}, { status: 401 });
  const body = u.pathname === '/2/users/me' ? { data: { id: '9', username: 'OwnbackTech' } } : answer(u);
  return new Response(JSON.stringify(body), { status: body === null ? 503 : 200 });
});
const BACK = 'https://app.example.test/admin/rewards/x';
const start = () => new URL(connectUrl('boss', BACK));
const connect = () => finishConnect('boss', 'good', start().searchParams.get('state')!);
beforeAll(async () => { stop = (await testDb()).stop; await connect(); }, 60_000);
beforeEach(() => { asked = []; forms = []; bearer = []; tokenError = null; });
afterAll(async () => { await stop(); vi.unstubAllGlobals(); process.env = env; });
const ask = async (action: Parameters<typeof whoDid>[0], target: string, ids: string[]) => { const r = await whoDid(action, target, new Set(ids)); return [[...r.did], [...r.no]]; };
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(100 + i) }));

it('asks about each person when the page is ours; no answer is not a no', async () => {
  answer = () => ({ data: [{ id: '1', connection_status: ['followed_by', 'following'] }, { id: '2', connection_status: [] }, { id: '3' }] });
  expect(await ask('follow', 'ownbacktech', ['1', '2', '3', '4'])).toEqual([['1'], ['2']]);
  expect(asked.at(-1)!.searchParams.get('user.fields')).toBe('connection_status');
});
it('looks for replies by these people only, inside the query limit', async () => {
  const ids = Array.from({ length: 30 }, (_, i) => `19000000000000000${String(i).padStart(2, '0')}`);
  answer = () => ({ data: [{ id: '5', author_id: ids[0] }, { id: '6', author_id: 'someone' }] });
  const [did, no] = await ask('reply', '1234567890123456789', ids);
  expect([did, no!.length]).toEqual([[ids[0]], 29]);
  expect(asked).toHaveLength(3);
  for (const u of asked) expect(u.searchParams.get('query')!.length).toBeLessThanOrEqual(512);
});
it('trusts a missing like or repost only when the list is whole', async () => {
  for (const action of ['like', 'repost'] as const) {
    answer = () => ({ data: people(3) });
    expect(await ask(action, '5', ['100', '1'])).toEqual([['100'], ['1']]);
    answer = () => ({ data: people(100) });
    expect(await ask(action, '5', ['100', '1'])).toEqual([['100'], []]);
    answer = () => ({ meta: { result_count: 0 } });
    expect(await ask(action, '5', ['1'])).toEqual([[], []]);
  }
});
it('says so when X fails, instead of answering no', async () => {
  answer = () => null;
  await expect(ask('like', '5', ['1'])).rejects.toThrow('X answered 503');
});

describe('our own X sign-in', () => {
  const expire = () => getSql()`UPDATE reward_x_connection SET expires_at = now()`;
  it('asks for read-only access with PKCE, and keeps the tokens sealed', async () => {
    const u = start(), q = u.searchParams;
    expect(u.origin + u.pathname).toBe('https://x.com/i/oauth2/authorize');
    expect(q.get('scope')).toBe('tweet.read users.read follows.read like.read offline.access');
    expect([q.get('code_challenge_method'), q.get('redirect_uri'), q.get('state')!.length < 500]).toEqual(['S256', BACK, true]);
    expect(await finishConnect('boss', 'good', q.get('state')!)).toBe('OwnbackTech');
    const { createHash } = await import('node:crypto');
    expect(createHash('sha256').update(forms[0]!.get('code_verifier')!).digest('base64url')).toBe(q.get('code_challenge'));
    const [row] = await getSql()`SELECT * FROM reward_x_connection`;
    expect(JSON.stringify(row)).not.toMatch(/access-|refresh-/);
    expect(unseal(row!.access_sealed)).toBe(live.access);
  });
  it('refuses a changed, foreign or old way back', async () => {
    const state = start().searchParams.get('state')!;
    await expect(finishConnect('someone-else', 'good', state)).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(finishConnect('boss', 'good', `${state.slice(0, -4)}AAAA`)).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(finishConnect('boss', 'good', seal('hello'))).rejects.toMatchObject({ code: 'VALIDATION' });
    vi.useFakeTimers({ now: Date.now() + 11 * 60_000, toFake: ['Date'] });
    try { await expect(finishConnect('boss', 'good', state)).rejects.toMatchObject({ code: 'VALIDATION' }); } finally { vi.useRealTimers(); }
    expect(forms).toHaveLength(0);
    await expect(finishConnect('boss', 'bad', state)).rejects.toMatchObject({ code: 'VALIDATION' });
    expect(await xState()).toMatchObject({ account: 'OwnbackTech', broken: false }); // the working connection stays
  });
  it('renews once, however many ask at the same time', async () => {
    await expire();
    const got = await Promise.all([xToken(), xToken(), xToken()]);
    expect([new Set(got).size, got[0], forms.length]).toEqual([1, live.access, 1]);
  });
  it('renews when X ends a token early', async () => {
    live.access = 'gone';
    answer = () => ({ data: people(3) });
    expect(await ask('like', '5', ['100'])).toEqual([['100'], []]);
    expect(bearer).toHaveLength(2);
  });
  it('a hiccup or a wrong secret never drops the connection', async () => {
    await expire();
    for (const e of [[503, ''], [401, 'invalid_client']] as [number, string][]) { tokenError = e; await expect(xToken()).rejects.toThrow('X '); }
    tokenError = null;
    expect(await xToken()).toBe(live.access);
  });
  it('when X ends the sign-in, claims wait for a person, and connecting again checks them', async () => {
    const id = await addUser(), c = (await campaigns(true)).find((x) => x.kind === 'x_follow')!.id;
    await getSql()`UPDATE reward_campaigns SET status = 'live' WHERE id = ${c}::uuid`;
    await linkX(id, { did: 'd', x: { subject: '77', username: 'amy' } } as never);
    answer = () => ({ data: [{ id: '77', connection_status: [] }] });
    expect(await claimCampaign(id, c, {})).toMatchObject({ state: 'pending' });
    await expire(); tokenError = [400, 'invalid_request'];
    await checkX(new Date(Date.now() + 120_000));
    expect(await xState()).toMatchObject({ broken: true });
    await checkX(new Date(Date.now() + 3_600_000));
    const state = async () => (await getSql()`SELECT state, reason FROM reward_claims WHERE user_id = ${id}::uuid AND action = 'follow'`)[0];
    expect(await state()).toMatchObject({ state: 'review', reason: 'no_x_keys' });
    tokenError = null; await connect();
    answer = () => ({ data: [{ id: '77', connection_status: ['followed_by'] }] });
    await checkX(new Date(Date.now() + 1000));
    expect(await state()).toMatchObject({ state: 'approved' });
  });
  it('a changed TOKEN_ENC_KEY asks to connect again instead of failing forever', async () => {
    const old = process.env.TOKEN_ENC_KEY;
    process.env.TOKEN_ENC_KEY = Buffer.alloc(32, 8).toString('base64');
    await expect(xToken()).rejects.toThrow('Connect X again');
    expect(await xState()).toMatchObject({ broken: true });
    process.env.TOKEN_ENC_KEY = old;
  });
});

/** Rewards over HTTP: who may call what, bad input, repeated requests, and the admin gate. The rules themselves are in rewards-db.test.ts. */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getSql } from '../src/db/client.js';
import { createSession } from '../src/lib/http.js';
import { memoryPool, setPool } from '../src/lib/rewards/pool.js';
import { setReader } from '../src/lib/rewards/holds.js';
import { addUser, testDb } from './helpers/db.js';

const env = { ...process.env };
let stop: () => Promise<void>, app: ReturnType<typeof createApp>;
let sid: string, user: string, campaign: string;
const didOf = (token: string) => `did:privy:mock_${createHash('sha256').update(token).digest('hex').slice(0, 24)}`;
const evmOf = (token: string) => `0x${createHash('sha256').update(`${didOf(token)}evm`).digest('hex').slice(0, 40)}`;

beforeAll(async () => {
  // Made-up logins: no Privy keys, mocked chain (lib/privy.ts mockIdentity).
  for (const k of ['PRIVY_APP_ID', 'NEXT_PUBLIC_PRIVY_APP_ID', 'PRIVY_APP_SECRET', 'ALERT_WEBHOOK_URL']) delete process.env[k];
  Object.assign(process.env, { MOCK_CHAIN: '1', REWARDS_ENABLED: '1', SESSION_SECRET: 'test', ADMIN_USER_IDS: didOf('boss') });
  stop = (await testDb()).stop;
  setPool(memoryPool());
  setReader(async () => ({ value: 25_000_000n, atLeast: false, held: new Map() }));
  app = createApp();
  user = await addUser({ did: didOf('amy'), evm: evmOf('amy') });
  sid = await createSession(user);
}, 60_000);
afterAll(async () => { setPool(undefined); setReader(null); await stop(); process.env = env; });

type Opt = { body?: unknown; sid?: string | null; key?: string; admin?: string; raw?: Record<string, string> };
async function call(method: string, path: string, o: Opt = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...o.raw };
  const s = o.sid === undefined ? sid : o.sid;
  if (s) headers.authorization = `Bearer ${s}`;
  if (o.key) headers['Idempotency-Key'] = o.key;
  if (o.admin) headers['x-privy-token'] = o.admin;
  const r = await app.request(`/api${path}`, { method, headers, ...(method === 'GET' ? {} : { body: JSON.stringify(o.body ?? {}) }) });
  return { status: r.status, body: await r.json() as any, headers: r.headers };
}
const admin = (method: string, path: string, body?: unknown) => call(method, `/admin/rewards${path}`, { sid: null, admin: 'boss', body });

describe('who may call', () => {
  it('needs a session, and a CSRF pair from browsers', async () => {
    for (const [m, p] of [['GET', '/rewards'], ['GET', '/rewards/history'], ['GET', '/rewards/leaderboard'], ['POST', '/rewards/refresh'], ['POST', '/rewards/redeem']] as const) expect((await call(m, p, { sid: null })).status, p).toBe(401);
    expect((await call('POST', '/rewards/refresh', { sid: null, raw: { cookie: `ob_session=${sid}` } })).status).toBe(401);
    expect((await call('POST', '/rewards/refresh', { sid: null, raw: { cookie: `ob_session=${sid}; ob_csrf=a`, 'x-ob-csrf': 'a' } })).status).toBe(200);
  });
  it('hides every admin address from everyone else', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    for (const [m, p] of [['GET', ''], ['PUT', '/settings'], ['POST', '/campaigns'], ['PUT', `/campaigns/${id}`], ['GET', '/review'], ['POST', `/claims/${id}`], ['POST', `/redemptions/${id}`], ['GET', '/people'], ['GET', `/people/${id}`], ['POST', `/people/${id}`], ['POST', '/run'], ['POST', '/reconcile'], ['GET', '/pool'], ['POST', '/pool/action'], ['POST', '/pool/sent'], ['POST', '/x/connect'], ['POST', '/x/finish']] as const) {
      expect((await call(m, `/admin/rewards${p}`)).status, `${m} ${p}`).toBe(404);
      expect((await call(m, `/admin/rewards${p}`, { admin: 'amy' })).status, `${m} ${p}`).toBe(404);
    }
  });
  it('is off without the switch', async () => {
    process.env.REWARDS_ENABLED = '0';
    const r = await call('GET', '/rewards');
    process.env.REWARDS_ENABLED = '1';
    expect([r.status, r.body.error.code]).toEqual([404, 'FEATURE_OFF']);
  });
});

describe('one person end to end', () => {
  it('the owner creates a campaign; bad ones say which field is wrong', async () => {
    const bad = await admin('POST', '/campaigns', { kind: 'x_engage', title: 'Post', points: 0, params: { postUrl: 'https://example.com/1', actions: { like: 10 } }, status: 'live' });
    expect([bad.status, bad.body.error.code]).toEqual([400, 'VALIDATION']);
    expect(bad.body.error.details.issues.length).toBeGreaterThan(0);
    const ok = await admin('POST', '/campaigns', { kind: 'link_review', title: 'Send a reel', points: 2000, maxUsers: 5, status: 'live' });
    expect(ok.status).toBe(200);
    const desk = await admin('GET', '');
    campaign = desk.body.campaigns.find((c: { title: string }) => c.title === 'Send a reel').id;
    const page = await call('GET', '/rewards');
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect(page.body.campaigns.find((c: { id: string }) => c.id === campaign)).toMatchObject({ spots: { max: 5, left: 5 }, points: '2000' });
  });
  it('pause and hide show at once', async () => {
    const seen = async () => (await call('GET', '/rewards')).body.campaigns.find((c: { id: string }) => c.id === campaign)?.status;
    await admin('PUT', `/campaigns/${campaign}`, { status: 'paused' });
    expect(await seen()).toBe('paused');
    expect((await call('POST', `/rewards/campaigns/${campaign}/claim`, { body: { url: 'https://instagram.com/reel/1' } })).body.error).toMatchObject({ code: 'REWARD_UNAVAILABLE', details: { reason: 'paused' } });
    await admin('PUT', `/campaigns/${campaign}`, { status: 'live', hidden: true });
    expect(await seen()).toBeUndefined();
    await admin('PUT', `/campaigns/${campaign}`, { hidden: false });
    expect(await seen()).toBe('live');
  });
  it('claim, approve, redeem once for a repeated request, approve, collect', async () => {
    expect((await call('POST', `/rewards/campaigns/${campaign}/claim`, { body: { url: 'javascript:alert(1)' } })).status).toBe(400);
    expect((await call('POST', `/rewards/campaigns/${campaign}/claim`, { body: { url: 'https://instagram.com/reel/1' } })).body).toEqual({ state: 'review' });
    const [waiting] = (await admin('GET', '/review')).body.claims;
    expect((await admin('POST', `/claims/${waiting.id}`, { approve: true })).status).toBe(200);

    const buy = (key: string | undefined, points: number, accessToken = 'amy') => call('POST', '/rewards/redeem', { key, body: { points, accessToken } });
    expect((await buy('k1', 1500)).body.error).toMatchObject({ code: 'REDEEM_CLOSED', details: { reason: 'off' } });
    expect((await admin('PUT', '/settings', { redeemOpen: true })).status).toBe(200);
    expect((await buy(undefined, 1500)).body.error.code).toBe('VALIDATION');
    expect((await buy('k2', 1500, 'eve')).status).not.toBe(200); // someone else's login
    expect((await buy('k2', 990)).body.error.code).toBe('POINTS_TOO_LOW');
    const one = await buy('k3', 1500), again = await buy('k3', 1500);
    expect(one.body).toMatchObject({ points: '1500', usd6: '1500000', state: 'review' });
    expect(again.body.id).toBe(one.body.id);
    expect((await call('GET', '/rewards')).body.totals).toMatchObject({ earnedPoints: '2000', redeemablePoints: '500', redeemedPoints: '1500', reviewUsd6: '1500000' });

    expect((await admin('POST', `/redemptions/${one.body.id}`, { approve: true })).status).toBe(200);
    expect((await call('POST', `/rewards/redemptions/${one.body.id}/claim`, { body: { accessToken: 'amy' } })).body.state).toBe('claimed');
    expect((await call('GET', '/rewards')).body.totals).toMatchObject({ toClaimUsd6: '0', claimedUsd6: '1500000' });
    const kinds = (await call('GET', '/rewards/history')).body.items.map((i: { kind: string }) => i.kind);
    expect(kinds).toEqual(['claimed', 'redeem', 'earn']);
    const person = (await admin('GET', `/people/${user}`)).body;
    expect(person.totals.claimedUsd6).toBe('1500000');
    expect(person.history.items).toHaveLength(3);
  });
  it('never shows a name or email on the leaderboard', async () => {
    const [row] = (await call('GET', '/rewards/leaderboard')).body.rows;
    expect(row).toMatchObject({ rank: 1, points: '2000', me: true });
    const [u] = await getSql()<{ email: string; display_name: string }[]>`SELECT email, display_name FROM users WHERE id = ${user}::uuid`;
    expect(JSON.stringify(row)).not.toContain(u!.display_name);
    expect(JSON.stringify(row)).not.toContain(u!.email);
  });
});

describe('invite link', () => {
  it('counts for new people only', async () => {
    const [me] = await getSql()<{ referral_code: string }[]>`SELECT referral_code FROM users WHERE id = ${user}::uuid`;
    const join = (accessToken: string) => call('POST', '/auth/privy', { sid: null, body: { accessToken, ref: me!.referral_code } });
    expect((await join('newbie')).status).toBe(200);
    expect((await join('amy')).status).toBe(200);
    expect((await call('POST', '/auth/privy', { sid: null, body: { accessToken: 'plain', ref: '<bad>' } })).status).toBe(200);
    const by = async (t: string) => (await getSql()<{ r: string | null }[]>`SELECT referred_by AS r FROM users WHERE privy_did = ${didOf(t)}`)[0]?.r;
    expect([await by('newbie'), await by('amy'), await by('plain')]).toEqual([user, null, null]);
  });
});

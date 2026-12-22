/** What an admin's edits do to people who are already in a campaign, and that every screen adds up (docs/20 § What an edit does). */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getSql } from '../src/db/client.js';
import { newId } from '../src/lib/ids.js';
import { claimCampaign, setX, syncActions } from '../src/lib/rewards/earn.js';
import { readWallet, setReader } from '../src/lib/rewards/holds.js';
import { memoryPool, poolId, setPool } from '../src/lib/rewards/pool.js';
import { claimRedemption, decideRedemption, reconcile, redeem, setIdentify } from '../src/lib/rewards/redeem.js';
import { ensureUser } from '../src/lib/rewards/store.js';
import { forgetCampaigns, rewardsPage } from '../src/lib/rewards/view.js';
import { runRewards } from '../src/lib/rewards/worker.js';
import { addUser, testDb } from './helpers/db.js';

const env = { ...process.env };
const didOf = (token: string) => `did:privy:mock_${createHash('sha256').update(token).digest('hex').slice(0, 24)}`;
let stop: () => Promise<void>, app: ReturnType<typeof createApp>;
const money = new Map<string, bigint>();
beforeAll(async () => {
  for (const k of ['PRIVY_APP_ID', 'NEXT_PUBLIC_PRIVY_APP_ID', 'PRIVY_APP_SECRET', 'ALERT_WEBHOOK_URL']) delete process.env[k];
  Object.assign(process.env, { MOCK_CHAIN: '1', REWARDS_ENABLED: '1', SESSION_SECRET: 'test', ADMIN_USER_IDS: didOf('boss') });
  stop = (await testDb()).stop;
  app = createApp();
}, 60_000);
afterAll(async () => { setReader(null); setX(null); setIdentify(null); setPool(undefined); await stop(); process.env = env; });
beforeEach(async () => {
  const sql = getSql();
  await sql`UPDATE users SET referred_by = NULL`; await sql`DELETE FROM users`; await sql`DELETE FROM reward_redemptions`; await sql`DELETE FROM reward_identities`; await sql`DELETE FROM reward_campaigns`;
  await sql`UPDATE reward_settings SET redeem_open = true, auto_approve_usd6 = 0, lease_until = NULL`;
  money.clear(); setX(null); setPool(memoryPool());
  setReader(async (u) => ({ value: money.get(u.id) ?? 0n, atLeast: false, held: new Map() }));
  setIdentify(async (did) => { const [u] = await sql<{ evm_address: string }[]>`SELECT evm_address FROM users WHERE privy_did = ${did}`; return { did, email: null, displayName: '', evmAddress: u?.evm_address ?? null, solAddress: null }; });
  forgetCampaigns();
});

async function admin(method: string, path: string, body?: unknown) {
  const r = await app.request(`/api/admin/rewards${path}`, { method, headers: { 'content-type': 'application/json', 'x-privy-token': 'boss' }, ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }) });
  return { status: r.status, body: await r.json() as any };
}
const HOUR = 3_600_000;
const create = async (kind: string, o: Record<string, unknown> = {}) => {
  const r = await admin('POST', '/campaigns', { kind, title: 'Test', status: 'live', startsAt: new Date(Date.now() - 720 * HOUR).toISOString(), ...o });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.id as string;
};
const edit = async (id: string, b: Record<string, unknown>) => { const r = await admin('PUT', `/campaigns/${id}`, b); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const person = (n = 0) => addUser().then(async (id) => { money.set(id, BigInt(n) * 1_000_000n); await ensureUser(getSql(), id); return id; });
const page = async (id: string) => { const [u] = await getSql()<{ c: string }[]>`SELECT referral_code AS c FROM users WHERE id = ${id}::uuid`; return rewardsPage({ id, referralCode: u?.c } as never); };
const shown = async (id: string, c: string) => (await page(id)).campaigns.find((x) => x.id === c);
const why = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { const x = e as { code?: string; details?: { reason?: string } }; return x.details?.reason ?? x.code; } };
const receipt = (user: string, at = new Date(), shop = newId()) => getSql()`INSERT INTO purchases (id, user_id, source, status, shop, purchased_on, amount_local, currency, created_at) VALUES (${newId()}::uuid, ${user}::uuid, 'photo', 'saved', ${shop}, '2026-12-20', '10.00', 'USD', ${at})`;
const points = async (id: string) => Number((await page(id)).totals.balancePoints);
const did = async (id: string) => (await getSql()<{ d: string }[]>`SELECT privy_did AS d FROM users WHERE id = ${id}::uuid`)[0]!.d;
const keep = async (id: string, days: number, from = new Date()) => { let t = from; for (let i = 0; i < days * 3; i++) { t = new Date(t.getTime() + 8 * HOUR); await readWallet(id, undefined, t); } return t; };

it('points: a running goal pays what it started with; the next person gets the new number', async () => {
  const c = await create('hold', { points: 1000, params: { minUsd6: '10000000', days: 1 } });
  const [a, b] = [await person(20), await person(20)];
  await claimCampaign(a, c, {});
  await edit(c, { points: 300 });
  await claimCampaign(b, c, {});
  await keep(a, 2); await keep(b, 2);
  expect([await points(a), await points(b)]).toEqual([1000, 300]);
});

it('pausing or ending keeps running goals, refuses new ones, and they still pay', async () => {
  for (const status of ['paused', 'ended']) {
    const c = await create('hold', { points: 500, params: { minUsd6: '10000000', days: 1 } });
    const [a, b] = [await person(20), await person(20)];
    await claimCampaign(a, c, {});
    await edit(c, { status });
    expect(await why(claimCampaign(b, c, {}))).toBe(status);
    expect((await shown(a, c))?.holds, status).toHaveLength(1);
    await keep(a, 2);
    expect(await points(a), status).toBe(500);
  }
});

it('hiding keeps it for people in it, and does not stop points for receipts', async () => {
  const c = await create('receipt_add', { points: 20, perUser: 5, per: 'week' });
  const a = await person();
  await edit(c, { hidden: true });
  await receipt(a); await syncActions();
  expect(await shown(a, c)).toBeUndefined();
  expect(await points(a)).toBe(20);
});

it('receipts added while paused count once it goes on', async () => {
  const c = await create('receipt_add', { points: 20, perUser: 5, per: 'week' });
  const a = await person();
  await edit(c, { status: 'paused' });
  await receipt(a); await syncActions();
  expect(await points(a)).toBe(0);
  await edit(c, { status: 'live' }); await syncActions();
  expect(await points(a)).toBe(20);
});

it('fewer spots than people in it: nobody is thrown out, new people see full', async () => {
  const c = await create('hold', { points: 500, maxUsers: 5, params: { minUsd6: '10000000', days: 1 } });
  const [a, b, d] = [await person(20), await person(20), await person(20)];
  await claimCampaign(a, c, {}); await claimCampaign(b, c, {});
  await edit(c, { maxUsers: 1 });
  expect((await shown(d, c))?.status).toBe('full');
  expect(await why(claimCampaign(d, c, {}))).toBe('full');
  expect((await shown(a, c))?.spots).toEqual({ max: 1, left: 0 });
  await keep(a, 2); await keep(b, 2);
  expect([await points(a), await points(b)]).toEqual([500, 500]);
});

it('a goal someone may finish several times can be started again', async () => {
  const c = await create('hold', { points: 100, perUser: 2, per: 'once', params: { minUsd6: '10000000', days: 1 } });
  const a = await person(20);
  await claimCampaign(a, c, {});
  await claimCampaign(a, c, {}); // a second tap while it runs starts nothing
  await keep(a, 2);
  expect((await shown(a, c))?.limit.used).toBe(1);
  await claimCampaign(a, c, {});
  expect((await shown(a, c))?.holds).toHaveLength(1);
  await keep(a, 2);
  expect(await points(a)).toBe(200);
  expect(await why(claimCampaign(a, c, {}))).toBe('limit');
});

it('an earlier start date also pays for receipts from then', async () => {
  const c = await create('receipt_add', { points: 20, perUser: 5, per: 'week', startsAt: new Date(Date.now() - HOUR).toISOString() });
  const a = await person();
  await receipt(a, new Date(Date.now() - 48 * HOUR)); await syncActions();
  expect(await points(a)).toBe(0);
  await edit(c, { startsAt: new Date(Date.now() - 72 * HOUR).toISOString() }); await syncActions();
  expect(await points(a)).toBe(20);
});

it('a changed post does not pay the same person again', async () => {
  const post = (n: string) => ({ postUrl: `https://x.com/ownbacktech/status/${n}`, actions: { like: 10, repost: 20 } });
  const c = await create('x_engage', { params: post('1111111111') });
  const a = await person();
  await getSql()`UPDATE reward_users SET x_id = '7', x_username = 'amy' WHERE user_id = ${a}::uuid`;
  setX({ whoDid: async () => ({ did: new Set(['7']), no: new Set() }) });
  await claimCampaign(a, c, { action: 'like' });
  expect(await points(a)).toBe(10);
  await edit(c, { params: post('2222222222') });
  expect(await why(claimCampaign(a, c, { action: 'like' }))).toBe('limit');
  expect(await why(claimCampaign(a, c, { action: 'repost' }))).toBe('ok');
  expect(await points(a)).toBe(30);
});

it('cannot go live after its own end date, or back to a draft once people are in it', async () => {
  const c = await create('hold', { points: 500, params: { minUsd6: '10000000', days: 1 } });
  await claimCampaign(await person(20), c, {});
  expect((await admin('PUT', `/campaigns/${c}`, { status: 'draft' })).status).toBe(400);
  await edit(c, { status: 'ended', endsAt: new Date(Date.now() - HOUR).toISOString() });
  expect((await admin('PUT', `/campaigns/${c}`, { status: 'live' })).status).toBe(400);
  await edit(c, { status: 'live', endsAt: null });
});

it('the inviter never sees how much money the friend has', async () => {
  const c = await create('referral', { points: 2000, params: { minUsd6: '10000000', days: 1 } });
  const a = await person(), f = await person(777);
  await getSql()`UPDATE users SET referred_by = ${a}::uuid WHERE id = ${f}::uuid`;
  await syncActions(); await readWallet(f);
  const h = (await shown(a, c))!.holds[0]!;
  expect(h.state).toBe('active');
  expect(JSON.stringify(h)).not.toContain('777');
  expect(h).not.toHaveProperty('addUsd6');
});

it('a friend who deletes the account frees the spot and the waiting points', async () => {
  const c = await create('referral', { points: 2000, params: { minUsd6: '10000000', days: 1 } });
  const a = await person(), f = await person(20);
  await getSql()`UPDATE users SET referred_by = ${a}::uuid WHERE id = ${f}::uuid`;
  await syncActions();
  expect((await page(a)).totals.pendingPoints).toBe('2000');
  await getSql()`DELETE FROM users WHERE id = ${f}::uuid`;
  await runRewards();
  expect((await page(a)).totals.pendingPoints).toBe('0');
  expect((await shown(a, c))?.limit.used).toBe(0);
});

it('someone blocked while X is checking does not keep the server awake', async () => {
  const c = await create('x_follow', { points: 100, params: { handle: 'ownbacktech' } });
  const a = await person();
  await getSql()`UPDATE reward_users SET x_id = '7', x_username = 'amy' WHERE user_id = ${a}::uuid`;
  setX({ whoDid: async () => ({ did: new Set(), no: new Set() }) });
  await claimCampaign(a, c, {});
  await admin('POST', `/people/${a}`, { blocked: true });
  await getSql()`UPDATE reward_claims SET next_check_at = now() - interval '1 minute'`;
  expect((await runRewards())!.getTime()).toBeGreaterThan(Date.now() + 60_000);
});

it('an invite-only task counts invited people only, however many others there are', async () => {
  const c = await create('receipt_add', { points: 20, perUser: 5, per: 'week', inviteOnly: true });
  const a = await person(), b = await person();
  for (let i = 0; i < 501; i++) await receipt(b, new Date(Date.now() - 2 * HOUR));
  await receipt(a);
  await admin('POST', `/people/${a}`, { inviteTo: c });
  await syncActions();
  expect([await points(a), await points(b)]).toEqual([20, 0]);
}, 30_000);

it('money that went out after the points were returned still adds up', async () => {
  const pool = memoryPool(); setPool(pool);
  const a = await person();
  await admin('POST', `/people/${a}`, { adjustPoints: 2000, note: 'gift' });
  const r = await redeem(a, 1000n, await did(a), 'k');
  await decideRedemption(r.id, false);
  pool.events.push({ id: poolId(r.id), to: r.to_address, amount: 1_000_000n, txHash: '0x1' });
  await reconcile();
  expect((await page(a)).totals).toMatchObject({ earnedPoints: '2000', balancePoints: '1000', redeemedPoints: '1000', claimedUsd6: '1000000' });
  expect((await admin('GET', '')).body.counts).toMatchObject({ earned: '2000', balance: '1000' });
});

it('after a few hundred random steps every screen shows the same numbers', async () => {
  let seed = 42;
  const rnd = (n: number) => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) % n;
  const cs = [await create('receipt_add', { points: 1200, perUser: 50, per: 'week', maxPoints: 60_000 }), await create('link_review', { points: 2500, perUser: 50 }), await create('hold', { points: 3000, perUser: 9, params: { minUsd6: '10000000', days: 1 } })];
  const people = await Promise.all(Array.from({ length: 6 }, () => person(20)));
  await getSql()`UPDATE users SET created_at = now() - interval '30 days'`;
  await getSql()`UPDATE reward_settings SET user_daily_usd6 = 1000000000, total_daily_usd6 = 1000000000`;
  const quiet = (p: Promise<unknown>) => p.catch((e: { code?: string }) => { if (!e.code || e.code === 'INTERNAL') throw e; });
  for (let i = 0; i < 300; i++) {
    const u = people[rnd(people.length)]!, c = cs[rnd(3)]!;
    switch (rnd(9)) {
      case 0: await receipt(u); await syncActions(u); break;
      case 1: await quiet(claimCampaign(u, cs[1]!, { url: `https://example.com/${i}` })); break;
      case 2: await quiet(claimCampaign(u, cs[2]!, {})); break;
      case 3: await keep(u, 2); break;
      case 4: await admin('PUT', `/campaigns/${c}`, [{ points: 1000 + rnd(9) * 100 }, { status: 'paused' }, { status: 'live' }, { maxUsers: 1 + rnd(6) }, { maxUsers: null }, { hidden: rnd(2) === 1 }][rnd(6)]); break;
      case 5: { const r = (await admin('GET', '/review')).body; for (const x of r.claims.slice(0, 2)) await admin('POST', `/claims/${x.id}`, { approve: rnd(3) > 0 }); break; }
      case 6: await quiet(redeem(u, 1000n, await did(u), `k${i}`)); break;
      case 7: { const r = (await admin('GET', '/review')).body.redemptions[0]; if (r) await decideRedemption(r.id, rnd(3) > 0); break; }
      default: { const r = (await page(u)).redemptions.find((x) => x.state === 'claimable'); if (r) await quiet(claimRedemption(u, r.id, await did(u))); else await admin('POST', `/people/${u}`, { adjustPoints: rnd(2) ? 50 : -30, note: 'test' }); }
    }
  }
  const desk = (await admin('GET', '')).body, list = (await admin('GET', '/people')).body.people as { id: string; earnedPoints: string; balancePoints: string; toClaimUsd6: string; claimedUsd6: string }[];
  const sum = (xs: (string | number)[]) => xs.reduce((n: bigint, x) => n + BigInt(x), 0n);
  const pages = await Promise.all(people.map(async (id) => ({ id, ...(await page(id)) })));
  for (const p of pages) {
    const t = p.totals, a = list.find((x) => x.id === p.id)!;
    expect(BigInt(t.earnedPoints) - BigInt(t.redeemedPoints)).toBe(BigInt(t.balancePoints)); // what came in − what went out
    expect(BigInt(t.balancePoints)).toBeGreaterThanOrEqual(-3000n);
    expect(BigInt(t.redeemedPoints) * 1000n).toBe(sum([t.reviewUsd6, t.toClaimUsd6, t.claimedUsd6])); // 1,000 points = $1
    expect([a.earnedPoints, a.balancePoints, a.claimedUsd6]).toEqual([t.earnedPoints, t.balancePoints, t.claimedUsd6]);
    expect(BigInt(a.toClaimUsd6)).toBe(sum([t.reviewUsd6, t.toClaimUsd6]));
  }
  expect(BigInt(desk.counts.balance)).toBe(sum(pages.map((p) => p.totals.balancePoints)));
  expect(BigInt(desk.counts.earned)).toBe(sum(pages.map((p) => p.totals.earnedPoints)));
  expect(BigInt(desk.counts.claimed)).toBe(sum(pages.map((p) => p.totals.claimedUsd6)));
  expect(BigInt(desk.pool.promisedUsd6)).toBe(sum(pages.flatMap((p) => [p.totals.reviewUsd6, p.totals.toClaimUsd6])));
  expect(100_000_000n - BigInt(desk.pool.balanceUsd6)).toBe(BigInt(desk.counts.claimed)); // money that left the pool = money people were shown as paid
  for (const c of desk.campaigns) {
    const [r] = await getSql()<{ out: string; people: number }[]>`SELECT COALESCE(sum(points), 0)::text AS out, count(DISTINCT user_id)::int AS people FROM reward_claims WHERE campaign_id = ${c.id}::uuid AND state <> 'rejected'`;
    expect([String(c.pointsOut), c.users]).toEqual([r!.out, r!.people]);
  }
  expect(desk.counts.claimed).not.toBe('0');
}, 90_000);

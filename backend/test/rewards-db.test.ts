/** Rewards from the database up (docs/20): claims, limits, maturity, X, redeeming, payouts and recovery, on real Postgres. */
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSql } from '../src/db/client.js';
import { newId } from '../src/lib/ids.js';
import { claimCampaign, linkX, setX, syncActions, checkX } from '../src/lib/rewards/earn.js';
import { easeHolds, readWallet, setReader, type Reading } from '../src/lib/rewards/holds.js';
import { memoryPool, poolId, setPool, uuidOf, type Pool } from '../src/lib/rewards/pool.js';
import { claimRedemption, decideRedemption, reconcile, redeem, sendOne, setIdentify } from '../src/lib/rewards/redeem.js';
import { approve, balanceOf, ensureUser, fileClaim, reject } from '../src/lib/rewards/store.js';
import { forgetCampaigns, history, leaderboard, rewardsPage, totals } from '../src/lib/rewards/view.js';
import { poolHealth, runRewards } from '../src/lib/rewards/worker.js';
import { backup, restore } from '../scripts/backup.js';
import { addUser, testDb } from './helpers/db.js';

process.env.REWARDS_ENABLED = '1';
process.env.SESSION_SECRET = 'test';
delete process.env.ALERT_WEBHOOK_URL;
let stop: () => Promise<void>;
let pool: ReturnType<typeof memoryPool>;
const wallets = new Map<string, Reading>();
const usd = (n: number) => BigInt(Math.round(n * 1_000_000));
const value = (id: string, n: number | null, o: Partial<Reading> = {}) => wallets.set(id, { value: n === null ? null : usd(n), atLeast: false, held: new Map(), ...o });

beforeAll(async () => { stop = (await testDb()).stop; }, 60_000);
afterAll(async () => { setReader(null); setX(null); setIdentify(null); setPool(undefined); await stop(); });
beforeEach(async () => {
  const sql = getSql();
  await sql`UPDATE users SET referred_by = NULL`;
  await sql`DELETE FROM users`;
  await sql`DELETE FROM reward_redemptions`;
  await sql`DELETE FROM reward_identities`;
  await sql`DELETE FROM reward_campaigns`;
  await sql`UPDATE reward_settings SET redeem_open = true, auto_approve_usd6 = 0, alerts = '{}', lease_until = NULL, user_daily_usd6 = 25000000, total_daily_usd6 = 100000000`;
  wallets.clear();
  setReader(async (u) => wallets.get(u.id) ?? { value: 0n, atLeast: false, held: new Map() });
  setX(null);
  setPool(pool = memoryPool());
  // The mock token is the login itself, so a test can also sign in as somebody else.
  setIdentify(async (did) => { const [u] = await sql<{ evm_address: string }[]>`SELECT evm_address FROM users WHERE privy_did = ${did}`; return { did, email: null, displayName: '', evmAddress: u?.evm_address ?? null, solAddress: null }; });
  forgetCampaigns();
});

type C = { kind?: string; points?: number; maxUsers?: number | null; maxPoints?: number | null; perUser?: number; per?: string; status?: string; hidden?: boolean; inviteOnly?: boolean; tierBonus?: boolean; params?: Record<string, unknown> };
async function campaign(o: C = {}): Promise<string> {
  const id = newId(), sql = getSql();
  await sql`INSERT INTO reward_campaigns (id, kind, title, status, hidden, points, max_users, max_points, per_user, per, invite_only, tier_bonus, params, starts_at)
    VALUES (${id}::uuid, ${o.kind ?? 'link_review'}, 'Test', ${o.status ?? 'live'}, ${o.hidden ?? false}, ${o.points ?? 100}, ${o.maxUsers ?? null}, ${o.maxPoints ?? null}, ${o.perUser ?? 1}, ${o.per ?? 'once'}, ${o.inviteOnly ?? false}, ${o.tierBonus ?? false}, ${sql.json((o.params ?? {}) as never)}, now() - interval '30 days')`;
  return id;
}
const give = async (user: string, points: number) => { const c = await campaign({ points }); await getSql().begin((tx) => fileClaim(tx, c, user, { ref: 'x', state: 'approved' })); };
const file = (c: string, u: string, ref: string, o = {}) => getSql().begin((tx) => fileClaim(tx, c, u, { ref, state: 'approved', ...o }));
const reason = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { const x = e as { code?: string; details?: { reason?: string } }; return x.details?.reason ?? x.code; } };
const did = async (id: string) => (await getSql()<{ d: string }[]>`SELECT privy_did AS d FROM users WHERE id = ${id}::uuid`)[0]!.d;
const events = async (id: string) => (await getSql()<{ kind: string }[]>`SELECT kind FROM events WHERE user_id = ${id}::uuid ORDER BY created_at, id`).map((e) => e.kind);
async function receipt(user: string, o: { source?: string; shop?: string; amount?: string; on?: string; status?: string } = {}) {
  const id = newId();
  await getSql()`INSERT INTO purchases (id, user_id, source, status, shop, purchased_on, amount_local, currency) VALUES (${id}::uuid, ${user}::uuid, ${o.source ?? 'photo'}, ${o.status ?? 'saved'}, ${o.shop ?? 'Shop'}, ${o.on ?? '2026-12-20'}, ${o.amount ?? '10.00'}, 'USD')`;
  return id;
}
/** Runs a hold forward: `days` of readings every 8 hours at this value. */
async function run(user: string, from: Date, days: number) {
  let t = from;
  for (let i = 0; i < days * 3; i++) { t = new Date(t.getTime() + 8 * 3_600_000); await readWallet(user, undefined, t); }
  return t;
}

describe('ledger', () => {
  it('pays a claim once, and nobody can edit a point entry', async () => {
    const u = await addUser(), c = await campaign();
    const { claim } = await file(c, u, 'a', { state: 'review' });
    expect(await balanceOf(getSql(), u)).toBe(0n);
    expect(await getSql().begin((tx) => approve(tx, claim.id))).toBe(true);
    expect(await getSql().begin((tx) => approve(tx, claim.id))).toBe(false);
    expect(await getSql().begin((tx) => reject(tx, claim.id, 'late'))).toBe(false);
    expect(await balanceOf(getSql(), u)).toBe(100n);
    expect(await events(u)).toEqual(['reward_earned']);
    await expect(getSql()`UPDATE reward_ledger SET points = 999`).rejects.toThrow('append-only');
    await expect(getSql()`INSERT INTO reward_ledger (user_id, kind, points, claim_id) VALUES (${u}::uuid, 'earn', 100, ${claim.id}::uuid)`).rejects.toThrow();
  });
});

describe('campaign limits', () => {
  it('stops at the user limit, and rejected people give the spot back', async () => {
    const c = await campaign({ maxUsers: 2, perUser: 5 });
    const [a, b, d] = [await addUser(), await addUser(), await addUser()];
    await file(c, a, '1');
    const second = await file(c, b, '1', { state: 'review' });
    expect(await reason(file(c, d, '1'))).toBe('full');
    expect(await reason(file(c, a, '2'))).toBe('ok'); // already in
    await getSql().begin((tx) => reject(tx, second.claim.id, 'no'));
    expect(await reason(file(c, d, '1'))).toBe('ok');
  });
  it('parallel requests cannot take the last spot twice', async () => {
    const c = await campaign({ maxUsers: 3 });
    const people = await Promise.all(Array.from({ length: 8 }, () => addUser()));
    const r = await Promise.all(people.map((p) => reason(file(c, p, '1'))));
    expect(r.filter((x) => x === 'ok')).toHaveLength(3);
  });
  it('counts per week by when it happened, and by points budget', async () => {
    const u = await addUser(), c = await campaign({ perUser: 2, per: 'week' });
    const monday = new Date('2026-12-14T00:00:00Z');
    await file(c, u, '1', { occurredAt: monday });
    await file(c, u, '2', { occurredAt: new Date('2026-12-20T23:59:59Z') });
    expect(await reason(file(c, u, '3', { occurredAt: new Date('2026-12-16T00:00:00Z') }))).toBe('limit');
    expect(await reason(file(c, u, '3', { occurredAt: new Date('2026-12-21T00:00:00Z') }))).toBe('ok');
    const b = await campaign({ maxPoints: 250, perUser: 9 });
    await file(b, u, '1'); await file(b, u, '2');
    expect(await reason(file(b, u, '3'))).toBe('budget');
    forgetCampaigns();
    expect((await rewardsPage({ id: await addUser() } as never)).campaigns.find((x) => x.id === b)!.status).toBe('full'); // no Start that can only fail
  });
  it('paused, ended, draft, blocked and invite-only refuse; the same thing twice returns the first', async () => {
    const u = await addUser();
    expect(await reason(file(await campaign({ status: 'paused' }), u, '1'))).toBe('paused');
    expect(await reason(file(await campaign({ status: 'ended' }), u, '1'))).toBe('ended');
    expect(await reason(claimCampaign(u, await campaign({ status: 'draft' }), {}))).toBe('NOT_FOUND');
    const inv = await campaign({ inviteOnly: true });
    expect(await reason(file(inv, u, '1'))).toBe('invite_only');
    await getSql()`INSERT INTO reward_invites (campaign_id, user_id) VALUES (${inv}::uuid, ${u}::uuid)`;
    const one = await file(inv, u, '1');
    expect((await file(inv, u, '1')).claim.id).toBe(one.claim.id);
    expect(await balanceOf(getSql(), u)).toBe(100n);
    await getSql()`UPDATE reward_users SET blocked = true WHERE user_id = ${u}::uuid`;
    expect(await reason(file(await campaign(), u, '1'))).toBe('blocked');
  });
  it('editing the points changes new claims only', async () => {
    const u = await addUser(), v = await addUser(), c = await campaign();
    const a = await file(c, u, '1', { state: 'review' });
    await getSql()`UPDATE reward_campaigns SET points = 500 WHERE id = ${c}::uuid`;
    await file(c, v, '1');
    await getSql().begin((tx) => approve(tx, a.claim.id));
    expect([await balanceOf(getSql(), u), await balanceOf(getSql(), v)]).toEqual([100n, 500n]);
  });
});

describe('maturity on the whole portfolio', () => {
  const params = { minUsd6: '10000000', days: 14 };
  it('starts when funded, shows progress, and pays after 14 days', async () => {
    const u = await addUser(), c = await campaign({ kind: 'hold', points: 1000, params });
    value(u, 0);
    await claimCampaign(u, c, {});
    let h = (await rewardsPage({ id: u } as never)).campaigns[0]!.holds[0]!;
    expect(h).toMatchObject({ state: 'waiting', valueUsd6: '0', addUsd6: '10000000' });
    value(u, 12);
    const start = new Date();
    await readWallet(u, undefined, start);
    const mid = await run(u, start, 13);
    h = (await rewardsPage({ id: u } as never)).campaigns[0]!.holds[0]!;
    expect(h).toMatchObject({ state: 'active', okSeconds: 13 * 86_400, needSeconds: 14 * 86_400 });
    expect(await balanceOf(getSql(), u)).toBe(0n);
    await run(u, mid, 1);
    expect(await balanceOf(getSql(), u)).toBe(1000n);
    expect(await events(u)).toEqual(['reward_earned']);
    await run(u, mid, 3);
    expect(await balanceOf(getSql(), u)).toBe(1000n);
  });
  it('a withdrawal pauses it and says how much to add; topping up continues it', async () => {
    const u = await addUser(), c = await campaign({ kind: 'hold', points: 1000, params });
    value(u, 12);
    await claimCampaign(u, c, {});
    let t = await run(u, new Date(), 5);
    value(u, 7.25);
    t = await run(u, t, 1);
    const [n] = await getSql()<{ payload: { addUsd6: string } }[]>`SELECT payload FROM events WHERE user_id = ${u}::uuid AND kind = 'reward_hold_low'`;
    expect(n!.payload.addUsd6).toBe('2750000');
    expect(await events(u)).toEqual(['reward_hold_low']);
    value(u, 10);
    t = await run(u, t, 10);
    expect(await balanceOf(getSql(), u)).toBe(1000n);
  });
  it('an unreadable balance never costs progress; a missing price only counts when it is proven enough', async () => {
    const u = await addUser(), c = await campaign({ kind: 'hold', points: 1000, params });
    value(u, 12);
    await claimCampaign(u, c, {});
    let t = await run(u, new Date(), 2);
    value(u, null); t = await run(u, t, 5);
    value(u, 3, { atLeast: true }); t = await run(u, t, 5);
    expect(await events(u)).toEqual([]);
    value(u, 11, { atLeast: true });
    await run(u, t, 3);
    expect(await balanceOf(getSql(), u)).toBe(1000n);
  });
  it('an easier goal reaches people already on it; a harder one does not', async () => {
    const u = await addUser(), c = await campaign({ kind: 'hold', points: 1000, params: { minUsd6: '100000000', days: 14 } });
    const edit = async (minUsd6: string, days: number) => { await getSql()`UPDATE reward_campaigns SET params = ${getSql().json({ minUsd6, days })} WHERE id = ${c}::uuid`; forgetCampaigns(); return easeHolds(c); };
    const hold = async () => (await rewardsPage({ id: u } as never)).campaigns[0]!.holds[0]!;
    value(u, 10.23);
    await claimCampaign(u, c, {});
    expect(await hold()).toMatchObject({ state: 'waiting', minUsd6: '100000000' });
    expect(await edit('10000000', 14)).toBe(1);
    expect(await hold()).toMatchObject({ minUsd6: '10000000', addUsd6: '0' });
    const from = new Date();
    await readWallet(u, undefined, from);
    expect(await hold()).toMatchObject({ state: 'active', points: '1000' });
    expect(await edit('100000000', 30)).toBe(0);
    expect(await hold()).toMatchObject({ minUsd6: '10000000', needSeconds: 14 * 86_400 });
    const t = await run(u, from, 5);
    expect(await edit('100000000', 4)).toBe(1); // fewer days: already done
    await readWallet(u, undefined, new Date(t.getTime() + 60_000));
    expect(await balanceOf(getSql(), u)).toBe(1000n);
  });
  it('a pause of the campaign keeps running holds', async () => {
    const u = await addUser(), c = await campaign({ kind: 'hold', points: 1000, params });
    value(u, 12);
    await claimCampaign(u, c, {});
    await getSql()`UPDATE reward_campaigns SET status = 'paused', hidden = true WHERE id = ${c}::uuid`;
    forgetCampaigns();
    expect((await rewardsPage({ id: u } as never)).campaigns).toHaveLength(1);
    expect((await rewardsPage({ id: await addUser() } as never)).campaigns).toHaveLength(0);
    await run(u, new Date(), 15);
    expect(await balanceOf(getSql(), u)).toBe(1000n);
  });
});

describe('receipts, buys and friends', () => {
  it('counts read receipts once, not typed ones, and sends a copy to review', async () => {
    const u = await addUser(), v = await addUser();
    await campaign({ kind: 'receipt_add', points: 20, perUser: 2, per: 'week' });
    await ensureUser(getSql(), u); await ensureUser(getSql(), v);
    await receipt(u, { shop: 'A' }); await receipt(u, { source: 'typed', shop: 'B' }); await receipt(u, { status: 'ready', shop: 'C' });
    await syncActions(u); await syncActions();
    expect(await balanceOf(getSql(), u)).toBe(20n);
    await new Promise((r) => setTimeout(r, 5));
    await receipt(v, { shop: 'a' }); // the same receipt from another person
    await syncActions();
    expect(await balanceOf(getSql(), v)).toBe(0n);
    expect((await getSql()`SELECT reason FROM reward_claims WHERE state = 'review'`)[0]).toMatchObject({ reason: 'same_receipt' });
    await receipt(u, { shop: 'D' }); await receipt(u, { shop: 'E' });
    await syncActions();
    expect(await balanceOf(getSql(), u)).toBe(40n); // two a week
    expect(await syncActions()).toBe(0);
  });
  it('a buy earns after it was kept; selling early does not', async () => {
    const u = await addUser(), sql = getSql();
    await campaign({ kind: 'buy_keep', points: 50, params: { minUsd6: '5000000', days: 7 } });
    await ensureUser(sql, u);
    const buy = async (spent: string) => {
      const [ap, b, e] = [newId(), newId(), newId()];
      await sql`INSERT INTO buy_approvals (id, user_id, hash, typed_data, signature, deadline, status, max_fee_usd6) VALUES (${ap}::uuid, ${u}::uuid, ${Buffer.from(ap)}, '{}', ${Buffer.from('s')}, now(), 'used', 0)`;
      await sql`INSERT INTO buy_batches (id, trigger, user_id, status, started_at, finished_at) VALUES (${b}::uuid, 'user', ${u}::uuid, 'done', now(), now())`;
      await sql`INSERT INTO buy_entries (id, batch_id, user_id, asset_id, status, amount_usd6, spent_usd6, approval_id, item_index, venue, qty) VALUES (${e}::uuid, ${b}::uuid, ${u}::uuid, 'co:nvidia', 'bought', ${spent}, ${spent}, ${ap}::uuid, 0, 'jupiter', 0.05)`;
    };
    await buy('4999999');
    expect(await syncActions()).toBe(0);
    await buy('5000000');
    expect(await syncActions()).toBe(1);
    value(u, 5, { held: new Map([['co:nvidia', 5_000_000n]]) });
    const t = await run(u, new Date(), 3);
    value(u, 5, { held: new Map([['co:nvidia', 4_999_999n]]) });
    await run(u, t, 6);
    expect(await balanceOf(sql, u)).toBe(0n);
    expect((await sql`SELECT reason FROM reward_claims`)[0]).toMatchObject({ reason: 'sold_early' });
  });
  it('an invited friend counts once they kept the money and added a receipt', async () => {
    const me = await addUser(), sql = getSql();
    await campaign({ kind: 'referral', points: 2000, perUser: 10, per: 'month', params: { minUsd6: '10000000', days: 14 } });
    await ensureUser(sql, me);
    const friend = await addUser({ referredBy: me });
    await syncActions();
    value(friend, 20);
    const t = await run(friend, new Date(), 15);
    expect(await balanceOf(sql, me)).toBe(0n);
    await receipt(friend);
    await run(friend, t, 1);
    expect(await balanceOf(sql, me)).toBe(2000n);
    expect(await balanceOf(sql, friend)).toBe(0n);
  });
});

describe('X', () => {
  const who = (id: string) => ({ did: '', email: null, displayName: '', evmAddress: null, solAddress: null, x: { subject: id, username: `n${id}` } });
  it('one X account earns for one Ownback account, even after the account is deleted', async () => {
    const a = await addUser(), b = await addUser();
    await campaign({ kind: 'x_connect', points: 100 });
    await linkX(a, who('77')); await linkX(a, who('77'));
    expect(await balanceOf(getSql(), a)).toBe(100n);
    expect(await reason(linkX(b, who('77')))).toBe('X_ALREADY_USED');
    expect(await reason(linkX(a, who('78')))).toBe('X_ALREADY_USED');
    await getSql()`DELETE FROM users WHERE id = ${a}::uuid`;
    expect(await reason(linkX(b, who('77')))).toBe('X_ALREADY_USED');
  });
  const post = { kind: 'x_engage', params: { postUrl: 'https://x.com/ownbacktech/status/1234567890', actions: { like: 10, reply: 30 } } };
  const see = (did: string[], no: string[] = []) => ({ did: new Set(did), no: new Set(no) });
  const claims = async (u: string) => (await getSql()<{ s: string }[]>`SELECT action || ':' || state || ':' || COALESCE(reason, '') AS s FROM reward_claims WHERE user_id = ${u}::uuid ORDER BY action`).map((r) => r.s);
  it('pays at once when X already shows it, and asks once for everyone waiting later', async () => {
    const [a, b] = [await addUser(), await addUser()];
    const c = await campaign(post);
    expect(await reason(claimCampaign(a, c, { action: 'like' }))).toBe('X_NOT_LINKED');
    await linkX(a, who('1')); await linkX(b, who('2'));
    let done: string[] = ['1'];
    const calls: string[] = [];
    setX({ whoDid: async (action, target, wanted) => { calls.push(`${action}:${target}:${wanted.size}`); return see(done); } });
    expect(await reason(claimCampaign(a, c, { action: 'repost' }))).toBe('VALIDATION');
    expect((await claimCampaign(a, c, { action: 'like' })).state).toBe('approved');
    expect(await balanceOf(getSql(), a)).toBe(10n);
    done = [];
    for (const u of [a, b]) expect((await claimCampaign(u, c, { action: 'reply' })).state).toBe('pending');
    expect(await claims(b)).toEqual(['reply:pending:x_not_yet']);
    calls.length = 0; done = ['1', '2'];
    await checkX(new Date(Date.now() + 2 * 60_000));
    expect(calls).toEqual(['reply:1234567890:2']);
    expect([await balanceOf(getSql(), a), await balanceOf(getSql(), b)]).toEqual([40n, 30n]);
  });
  it('a miss ends in try again when X is sure, in review when it is not, and trying again works', async () => {
    const [a, b] = [await addUser(), await addUser()], c = await campaign(post);
    await linkX(a, who('1')); await linkX(b, who('2'));
    let answer = see([], ['1']);
    setX({ whoDid: async () => answer });
    for (const u of [a, b]) await claimCampaign(u, c, { action: 'like' });
    let now = Date.now();
    for (let i = 0; i < 4; i++) await checkX(new Date(now += 7 * 3_600_000));
    expect([await claims(a), await claims(b)]).toEqual([['like:rejected:x_not_done'], ['like:review:x_not_found']]);
    expect((await rewardsPage({ id: a } as never)).campaigns[0]!.steps![0]).toMatchObject({ state: 'rejected', reason: 'x_not_done' });
    answer = see(['1']);
    expect((await claimCampaign(a, c, { action: 'like' })).state).toBe('approved');
    expect(await balanceOf(getSql(), a)).toBe(10n);
  });
  it('X being down costs no try, and after a day a person looks', async () => {
    const a = await addUser(), c = await campaign(post);
    await linkX(a, who('1'));
    setX({ whoDid: async () => { throw new Error('X answered 503'); } });
    expect((await claimCampaign(a, c, { action: 'like' })).state).toBe('pending');
    await checkX(new Date(Date.now() + 2 * 60_000));
    expect((await getSql()`SELECT checks, state, reason FROM reward_claims`)[0]).toMatchObject({ checks: 0, state: 'pending', reason: 'x_down' });
    await checkX(new Date(Date.now() + 25 * 3_600_000));
    expect(await claims(a)).toEqual(['like:review:x_down']);
  });
  it('coming back from X awards what is there, files nothing for the rest, and cannot be hammered', async () => {
    const a = await addUser(), c = await campaign(post);
    await linkX(a, who('1'));
    let calls = 0;
    setX({ whoDid: async (action) => { calls++; return action === 'like' ? see(['1']) : see([], ['1']); } });
    expect((await claimCampaign(a, c, { auto: true })).state).toBe('approved');
    expect(await claims(a)).toEqual(['like:approved:']);
    expect((await claimCampaign(a, c, { auto: true })).state).toBe('none');
    expect(calls).toBe(2);
    await claimCampaign(a, c, { action: 'reply' }); await claimCampaign(a, c, { action: 'reply' });
    expect(calls).toBe(3); // Check again within 20 seconds doesn't ask X twice
  });
  it('connecting X before the campaign goes live still counts', async () => {
    const a = await addUser(), c = await campaign({ kind: 'x_connect', status: 'draft' });
    await linkX(a, who('1'));
    expect(await balanceOf(getSql(), a)).toBe(0n);
    await getSql()`UPDATE reward_campaigns SET status = 'live' WHERE id = ${c}::uuid`;
    await syncActions(a); await syncActions(a);
    expect(await balanceOf(getSql(), a)).toBe(100n);
  });
  it('before X is connected the claim waits for a person', async () => {
    const a = await addUser(), c = await campaign({ kind: 'x_follow', params: { handle: 'ownbacktech' } });
    await linkX(a, who('1'));
    expect(await claimCampaign(a, c, {})).toMatchObject({ state: 'review' });
    expect(await claimCampaign(a, c, { auto: true })).toMatchObject({ state: 'none' });
    setX({ whoDid: async () => see(['1']) }); // it was connected
    await checkX(new Date(Date.now() + 1000));
    expect(await balanceOf(getSql(), a)).toBe(100n);
  });
  it('the same link from a second person is refused', async () => {
    const a = await addUser(), b = await addUser(), c = await campaign();
    await claimCampaign(a, c, { url: 'https://www.instagram.com/reel/abc/?igsh=1' });
    expect(await reason(claimCampaign(b, c, { url: 'https://instagram.com/reel/abc' }))).toBe('duplicate');
    expect(await reason(claimCampaign(b, c, { url: 'javascript:alert(1)' }))).toBe('VALIDATION');
  });
});

describe('redeem and claim', () => {
  it('runs from points to USDC in the wallet, with matching totals and history', async () => {
    const u = await addUser(); const me = await did(u);
    await give(u, 2500);
    expect(await reason(redeem(u, 990n, me, 'k'))).toBe('POINTS_TOO_LOW');
    expect(await reason(redeem(u, 3000n, me, 'k'))).toBe('POINTS_TOO_LOW');
    expect(await reason(redeem(u, 1005n, me, 'k'))).toBe('VALIDATION');
    const r = await redeem(u, 2000n, me, 'k');
    expect(r).toMatchObject({ state: 'review', usd6: '2000000' });
    expect((await redeem(u, 2000n, me, 'k')).id).toBe(r.id); // double tap
    expect(await totals(u)).toMatchObject({ earnedPoints: '2500', balancePoints: '500', redeemedPoints: '2000', reviewUsd6: '2000000', toClaimUsd6: '0', claimedUsd6: '0' });
    expect((await claimRedemption(u, r.id, me)).state).toBe('review'); // not before approval
    await decideRedemption(r.id, true);
    expect(await totals(u)).toMatchObject({ toClaimUsd6: '2000000' });
    const paid = await claimRedemption(u, r.id, me);
    expect(paid).toMatchObject({ state: 'claimed' });
    expect((await claimRedemption(u, r.id, me)).state).toBe('claimed');
    expect(pool.events).toHaveLength(1);
    expect(pool.events[0]).toMatchObject({ id: poolId(r.id), amount: 2_000_000n });
    expect(await totals(u)).toMatchObject({ balancePoints: '500', toClaimUsd6: '0', claimedUsd6: '2000000' });
    expect((await history(u)).items.map((i) => i.kind)).toEqual(['claimed', 'redeem', 'earn']);
  });
  it('history pages cover every row once', async () => {
    const u = await addUser();
    await getSql()`INSERT INTO reward_users (user_id) VALUES (${u}::uuid)`;
    await getSql()`INSERT INTO reward_ledger (user_id, kind, points, note) SELECT ${u}::uuid, 'adjust', i, 'n' FROM generate_series(1, 75) i`; // all at the same moment
    const seen: string[] = [];
    let cursor: string | undefined;
    do { const p = await history(u, cursor); seen.push(...p.items.map((i) => i.id)); cursor = p.nextCursor ?? undefined; } while (cursor);
    expect(new Set(seen).size).toBe(75);
    expect(seen).toHaveLength(75);
  });
  it('refuses another login, a changed wallet, a new account, daily limits and an empty pool', async () => {
    const u = await addUser(), other = await addUser();
    await give(u, 100_000);
    const me = await did(u);
    expect(await reason(redeem(u, 1000n, await did(other), 'a'))).toBe('AUTH_INVALID');
    setIdentify(async () => ({ did: me, email: null, displayName: '', evmAddress: '0xdead', solAddress: null }));
    expect(await reason(redeem(u, 1000n, me, 'a'))).toBe('wallet');
    setIdentify(async () => ({ did: me, email: null, displayName: '', evmAddress: (await getSql()<{ e: string }[]>`SELECT evm_address AS e FROM users WHERE id = ${u}::uuid`)[0]!.e, solAddress: null }));
    expect(await reason(redeem(u, 25_010n, me, 'a'))).toBe('daily_limit');
    setPool(memoryPool(1_500_000n));
    await redeem(u, 1000n, me, 'a');
    expect(await reason(redeem(u, 1000n, me, 'b'))).toBe('pool_low'); // $1 of the $1.50 is already promised
    await getSql()`UPDATE reward_settings SET redeem_open = false`;
    expect(await reason(redeem(u, 1000n, me, 'c'))).toBe('off');
    await getSql()`UPDATE reward_settings SET redeem_open = true`;
    await getSql()`UPDATE users SET created_at = now() WHERE id = ${u}::uuid`;
    expect(await reason(redeem(u, 1000n, me, 'c'))).toBe('account_new');
  });
  it('a refusal returns the points once', async () => {
    const u = await addUser(); await give(u, 1000);
    const r = await redeem(u, 1000n, await did(u), 'a');
    expect(await decideRedemption(r.id, false, 'no')).toBe(true);
    expect(await decideRedemption(r.id, false, 'no')).toBe(false);
    expect(await decideRedemption(r.id, true)).toBe(false);
    expect(await balanceOf(getSql(), u)).toBe(1000n);
  });
  it('parallel redemptions cannot spend the same points', async () => {
    const u = await addUser(); await give(u, 1500);
    const me = await did(u);
    const r = await Promise.all(['a', 'b', 'c', 'd'].map((k) => reason(redeem(u, 1000n, me, k))));
    expect(r.filter((x) => x === 'ok')).toHaveLength(1);
    expect(await balanceOf(getSql(), u)).toBe(500n);
  });
  it('small amounts skip the review when the owner allows it', async () => {
    const u = await addUser(); await give(u, 3000);
    await getSql()`UPDATE reward_settings SET auto_approve_usd6 = 1000000`;
    expect((await redeem(u, 1000n, await did(u), 'a')).state).toBe('claimable');
    expect((await redeem(u, 1010n, await did(u), 'b')).state).toBe('review');
  });
});

describe('when something breaks', () => {
  async function ready() {
    const u = await addUser(); await give(u, 1000);
    const r = await redeem(u, 1000n, await did(u), 'a');
    await decideRedemption(r.id, true);
    return { u, r, me: await did(u) };
  }
  const row = async (id: string) => (await getSql()<{ state: string; error: string | null }[]>`SELECT state, error FROM reward_redemptions WHERE id = ${id}::uuid`)[0]!;

  it('the payment went out but we crashed before writing it down: it is found, not sent again', async () => {
    const { u, r, me } = await ready();
    const real = pool;
    const dies: Pool = { ...real, prepare: async (...a) => { const p = await real.prepare(...a); return { hash: p.hash, send: async () => { await p.send(); throw new Error('connection lost'); } }; } };
    setPool(dies);
    expect((await claimRedemption(u, r.id, me)).state).toBe('sending');
    setPool(real);
    await runRewards();
    expect((await row(r.id)).state).toBe('claimed');
    expect(real.events).toHaveLength(1);
  });
  it('Arc is down: it stays on its way and goes out later', async () => {
    const { u, r, me } = await ready();
    const real = pool;
    setPool({ ...real, paid: async () => { throw new Error('rpc down'); } });
    expect((await claimRedemption(u, r.id, me)).state).toBe('sending');
    expect((await row(r.id)).error).toBe('rpc down');
    setPool(real);
    await runRewards();
    expect(await row(r.id)).toEqual({ state: 'claimed', error: null });
    expect(real.events).toHaveLength(1);
  });
  it('many sends at once pay once', async () => {
    const { r } = await ready();
    await getSql()`UPDATE reward_redemptions SET state = 'sending', sent_at = now() WHERE id = ${r.id}::uuid`;
    await Promise.allSettled(Array.from({ length: 6 }, () => sendOne(r.id)));
    expect(pool.events).toHaveLength(1);
  });
  it('the chain paid more than our book: redeeming closes, and reconcile takes the points back', async () => {
    const { u, r, me } = await ready();
    await claimRedemption(u, r.id, me);
    // An older copy of the database: the redemption never happened here.
    await getSql()`DELETE FROM reward_ledger WHERE redemption_id = ${r.id}::uuid`;
    await getSql()`DELETE FROM reward_redemptions WHERE id = ${r.id}::uuid`;
    expect(await balanceOf(getSql(), u)).toBe(1000n);
    expect((await poolHealth(true)).level).toBe('mismatch');
    await runRewards();
    expect(await reason(redeem(u, 1000n, me, 'again'))).toBe('off');
    expect(await reconcile()).toEqual({ checked: 1, fixed: 1 });
    expect(await reconcile()).toEqual({ checked: 1, fixed: 0 });
    expect(await balanceOf(getSql(), u)).toBe(0n);
    expect((await poolHealth(true)).level).not.toBe('mismatch');
  });
  it('ids survive the trip to the contract and back', () => { const id = newId(); expect(uuidOf(poolId(id))).toBe(id); });
  it('warns when the pool is low', async () => {
    setPool(memoryPool(5_000_000n));
    expect((await poolHealth(true)).level).toBe('low');
    const send = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('ok'));
    process.env.ALERT_WEBHOOK_URL = 'https://hooks.example.test/x';
    await runRewards(); await runRewards();
    expect(send).toHaveBeenCalledTimes(1); // once a day per level
    delete process.env.ALERT_WEBHOOK_URL;
    send.mockRestore();
  });
  it('two servers never run the checks together', async () => {
    await getSql()`UPDATE reward_settings SET lease_until = now() + interval '5 minutes'`;
    expect(await runRewards()).toBeNull();
    await getSql()`UPDATE reward_settings SET lease_until = now() - interval '1 second'`; // the other one died
    expect(await runRewards()).toBeInstanceOf(Date);
  });
  it('a deleted account that comes back is blocked, and its payment record stays', async () => {
    const { u, r, me } = await ready();
    await claimRedemption(u, r.id, me);
    await getSql()`DELETE FROM users WHERE id = ${u}::uuid`;
    expect((await getSql()`SELECT user_id, state FROM reward_redemptions`)[0]).toMatchObject({ user_id: null, state: 'claimed' });
    const again = await addUser({ did: me });
    expect(await ensureUser(getSql(), again)).toMatchObject({ blocked: true, blocked_reason: 'returned' });
  });
  it('backup and restore give the same database back', async () => {
    const { u, r, me } = await ready();
    await claimRedemption(u, r.id, me);
    await addUser({ referredBy: u, name: `O'Neil "Ünï" 💸` });
    const copy = await backup(getSql());
    const other = await testDb({ use: false });
    const sql = postgres(other.url, { max: 1 });
    const counts = await restore(sql, copy);
    expect(counts).toMatchObject({ users: 2, reward_ledger: 2, reward_redemptions: 1 });
    const all = (q: postgres.Sql) => q`SELECT (SELECT json_agg(x ORDER BY id)::text FROM reward_ledger x) AS l, (SELECT json_agg(x ORDER BY id)::text FROM users x) AS u, (SELECT json_agg(x ORDER BY id)::text FROM reward_campaigns x) AS c`;
    expect(await all(sql)).toEqual(await all(getSql()));
    await sql`INSERT INTO reward_ledger (user_id, kind, points, note) VALUES (${u}::uuid, 'adjust', 5, 'next id is free')`;
    await expect(restore(sql, copy)).rejects.toThrow('already has users');
    await sql.end();
    await other.stop();
  }, 30_000);
});

describe('leaderboard', () => {
  it('hides names, ranks by earned points, and shows me even far down', async () => {
    const people = await Promise.all(Array.from({ length: 7 }, (_, i) => addUser({ name: `person${i}@secret` })));
    for (const [i, p] of people.entries()) await give(p, (i + 1) * 100);
    forgetCampaigns();
    const b = await leaderboard(people[0]!, 5);
    expect(b.rows.map((r) => r.points)).toEqual(['700', '600', '500', '400', '300']);
    expect(b.me).toEqual({ rank: 7, points: '100' });
    expect(JSON.stringify(b)).not.toMatch(/secret|erson/);
  });
});

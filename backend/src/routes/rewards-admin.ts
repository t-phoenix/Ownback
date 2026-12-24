/** Admin → Rewards (docs/20). Same Privy-token auth as the desk; every write is logged. */
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { getSql } from '../db/client.js';
import { jsonError } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { campaignPatch, checkCampaign, requireRewards, settingsPatch, type CampaignInput } from '../lib/rewards/config.js';
import { decideRedemption, MIN_KEY_GAS_USD6, reconcile, type Redemption } from '../lib/rewards/redeem.js';
import { buildPoolAction, poolAction, poolDesk, readPoolTx } from '../lib/rewards/admin-pool.js';
import { easeHolds } from '../lib/rewards/holds.js';
import { approve, notice, reject, settings, type Campaign } from '../lib/rewards/store.js';
import { campaigns, forgetCampaigns, history, redemptionJson, totals } from '../lib/rewards/view.js';
import { nudgeRewards, poolHealth, runRewards } from '../lib/rewards/worker.js';
import { forgetXError, xLastError } from '../lib/rewards/x-api.js';
import { connectUrl, finishConnect, xState } from '../lib/rewards/x-auth.js';
import { ApiError } from '../shared/errors.js';
import { RewardKinds } from '../shared/states.js';
import { adminIdentity } from './status.js';

export const rewardAdminRoutes = new Hono();

const route = (run: (c: Context, admin: string, wallet: string | null) => Promise<unknown>) => async (c: Context) => {
  try {
    const who = await adminIdentity(c);
    requireRewards();
    c.header('Cache-Control', 'no-store');
    return c.json((await run(c, who.did, who.evmAddress)) as object);
  } catch (e) {
    return jsonError(c, e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);
  }
};
const id = (c: Context) => z.string().uuid().parse(c.req.param('id'));
const log = (admin: string, action: string, target: string | null, detail: unknown = {}) =>
  getSql()`INSERT INTO reward_admin_log (admin_id, action, target, detail) VALUES (${admin}, ${action}, ${target}, ${getSql().json(detail as never)})`;

const settingsJson = (s: Awaited<ReturnType<typeof settings>>) => ({
  redeemOpen: s.redeem_open, minRedeemPoints: Number(s.min_redeem_points), autoApproveUsd6: s.auto_approve_usd6, userDailyUsd6: s.user_daily_usd6, totalDailyUsd6: s.total_daily_usd6,
  poolWarnUsd6: s.pool_warn_usd6, minAccountAgeDays: s.min_account_age_days, checksPerDay: s.checks_per_day, graceHours: s.grace_hours, leaderboardOn: s.leaderboard_on, tiers: s.tiers,
});
const input = (c: Campaign): CampaignInput => ({
  title: c.title, body: c.body, status: c.status, hidden: c.hidden, points: Number(c.points), maxUsers: c.max_users, maxPoints: c.max_points === null ? null : Number(c.max_points), perUser: c.per_user, per: c.per,
  inviteOnly: c.invite_only, tierBonus: c.tier_bonus, params: c.params, startsAt: c.starts_at.toISOString(), endsAt: c.ends_at?.toISOString() ?? null, sort: c.sort,
});

rewardAdminRoutes.get('/admin/rewards', route(async () => {
  const sql = getSql();
  const [s, pool, list, counts, logRows, x] = await Promise.all([
    settings(), poolHealth(true), campaigns(true),
    sql<{ people: number; earned: string; balance: string; claimed: string; claims: number; redemptions: number; holds: number; below: number; stuck: number }[]>`SELECT
      (SELECT count(*) FROM reward_users)::int AS people, ((SELECT COALESCE(sum(points), 0) FROM reward_ledger) + (SELECT COALESCE(sum(points), 0) FROM reward_redemptions WHERE state <> 'rejected' AND user_id IS NOT NULL))::text AS earned, (SELECT COALESCE(sum(points), 0) FROM reward_ledger)::text AS balance,
      (SELECT COALESCE(sum(usd6), 0) FROM reward_redemptions WHERE state = 'claimed')::text AS claimed, (SELECT count(*) FROM reward_claims WHERE state = 'review')::int AS claims,
      (SELECT count(*) FROM reward_redemptions WHERE state = 'review')::int AS redemptions, (SELECT count(*) FROM reward_holds WHERE state = 'active')::int AS holds,
      (SELECT count(*) FROM reward_holds WHERE state = 'below')::int AS below, (SELECT count(*) FROM reward_redemptions WHERE state = 'sending' AND error IS NOT NULL)::int AS stuck`,
    sql<{ action: string; target: string | null; at: Date }[]>`SELECT action, target, at FROM reward_admin_log ORDER BY id DESC LIMIT 20`,
    xState(),
  ]);
  return {
    settings: settingsJson(s), pool, x: { ...x, lastError: xLastError }, alertsSet: !!process.env.ALERT_WEBHOOK_URL, counts: counts[0],
    campaigns: list.map((c) => ({ id: c.id, kind: c.kind, ...input(c), users: c.taken, done: c.done, running: c.running, pointsOut: c.points_out })),
    log: logRows.map((l) => ({ ...l, at: l.at.toISOString() })),
  };
}));

rewardAdminRoutes.put('/admin/rewards/settings', route(async (c, admin) => {
  const b = settingsPatch.parse(await c.req.json());
  if (b.redeemOpen) {
    const p = await poolHealth(true);
    if (p.level === 'off' || p.level === 'unknown' || p.level === 'mismatch' || !p.signerOk || p.paused) throw new ApiError('REDEEM_CLOSED', { reason: p.level === 'mismatch' ? 'mismatch' : p.paused ? 'paused' : 'no_pool' });
    if (BigInt(p.signerGasUsd6 ?? 0) < MIN_KEY_GAS_USD6) throw new ApiError('REDEEM_CLOSED', { reason: 'no_gas' });
  }
  const s = { ...settingsJson(await settings()), ...b };
  const sql = getSql();
  await sql`UPDATE reward_settings SET redeem_open = ${s.redeemOpen}, min_redeem_points = ${s.minRedeemPoints}, auto_approve_usd6 = ${s.autoApproveUsd6}::bigint, user_daily_usd6 = ${s.userDailyUsd6}::bigint,
    total_daily_usd6 = ${s.totalDailyUsd6}::bigint, pool_warn_usd6 = ${s.poolWarnUsd6}::bigint, min_account_age_days = ${s.minAccountAgeDays}, checks_per_day = ${s.checksPerDay}, grace_hours = ${s.graceHours},
    leaderboard_on = ${s.leaderboardOn}, tiers = ${sql.json(s.tiers as never)}, updated_at = now() WHERE id = 1`;
  await log(admin, 'settings', null, b);
  return s;
}));

const NEW: CampaignInput = { title: '', body: '', status: 'draft', hidden: false, points: 100, maxUsers: null, maxPoints: null, perUser: 1, per: 'once', inviteOnly: false, tierBonus: false, params: {}, startsAt: '', endsAt: null, sort: 100 };
async function save(cid: string, kind: Campaign['kind'], v: CampaignInput) {
  const sql = getSql();
  await sql`
    INSERT INTO reward_campaigns (id, kind, title, body, status, hidden, points, max_users, max_points, per_user, per, invite_only, tier_bonus, params, starts_at, ends_at, sort)
    VALUES (${cid}::uuid, ${kind}, ${v.title}, ${v.body}, ${v.status}, ${v.hidden}, ${v.points}, ${v.maxUsers}, ${v.maxPoints}, ${v.perUser}, ${v.per}, ${v.inviteOnly}, ${v.tierBonus}, ${sql.json(v.params as never)}, ${v.startsAt}, ${v.endsAt}, ${v.sort})
    ON CONFLICT (id) DO UPDATE SET title = excluded.title, body = excluded.body, status = excluded.status, hidden = excluded.hidden, points = excluded.points, max_users = excluded.max_users, max_points = excluded.max_points,
      per_user = excluded.per_user, per = excluded.per, invite_only = excluded.invite_only, tier_bonus = excluded.tier_bonus, params = excluded.params, starts_at = excluded.starts_at, ends_at = excluded.ends_at, sort = excluded.sort, updated_at = now()`;
  forgetCampaigns();
}
rewardAdminRoutes.post('/admin/rewards/campaigns', route(async (c, admin) => {
  const { kind, ...rest } = z.object({ kind: z.enum(RewardKinds) }).passthrough().parse(await c.req.json());
  const v = checkCampaign(kind, { ...NEW, startsAt: new Date().toISOString(), ...campaignPatch.required({ title: true }).parse(rest) });
  const cid = newId();
  await save(cid, kind, v);
  await log(admin, 'campaign_new', cid, { title: v.title });
  return { id: cid };
}));
rewardAdminRoutes.put('/admin/rewards/campaigns/:id', route(async (c, admin) => {
  const cid = id(c);
  const patch = campaignPatch.parse(await c.req.json());
  const [old] = await getSql()<Campaign[]>`SELECT * FROM reward_campaigns WHERE id = ${cid}::uuid`;
  if (!old) throw new ApiError('NOT_FOUND');
  const next = { ...input(old), ...patch };
  // Going live for the first time counts from now, not from when the draft was made.
  if (patch.status === 'live' && old.status === 'draft' && !patch.startsAt && old.starts_at < new Date()) next.startsAt = new Date().toISOString();
  const refuse = (path: string, message: string) => new ApiError('VALIDATION', { issues: [{ path, message }] });
  if (patch.status === 'live' && next.endsAt && next.endsAt <= new Date().toISOString()) throw refuse('endsAt', 'That end date has passed. Edit the campaign and move or clear it first.');
  if (patch.status === 'draft' && old.status !== 'draft' && (await getSql()`SELECT 1 FROM reward_claims WHERE campaign_id = ${cid}::uuid LIMIT 1`).length) throw refuse('status', 'People are already in it. Pause or end it instead.');
  await save(cid, old.kind, checkCampaign(old.kind, next));
  const eased = await easeHolds(cid);
  if (eased) nudgeRewards(new Date());
  await log(admin, 'campaign_edit', cid, eased ? { ...patch, eased } : patch);
  return { id: cid, eased };
}));

rewardAdminRoutes.get('/admin/rewards/review', route(async () => {
  const sql = getSql();
  const [claims, money] = await Promise.all([
    sql`SELECT r.id, r.user_id AS "userId", c.title, c.kind, r.action, r.points::text, r.reason, r.evidence, r.created_at AS at, u.display_name AS name, u.email, ru.x_username AS "xUsername", c.params->>'postUrl' AS "postUrl", c.params->>'handle' AS handle
      FROM reward_claims r JOIN reward_campaigns c ON c.id = r.campaign_id JOIN users u ON u.id = r.user_id LEFT JOIN reward_users ru ON ru.user_id = r.user_id WHERE r.state = 'review' ORDER BY r.created_at LIMIT 100`,
    sql`SELECT d.id, d.user_id AS "userId", d.points::text, d.usd6::text, d.state, d.checks, d.error, d.created_at AS at, u.display_name AS name, u.email, u.created_at AS "joinedAt",
      (SELECT count(*) FROM reward_claims x WHERE x.user_id = d.user_id AND x.state = 'approved')::int AS "doneCount"
      FROM reward_redemptions d LEFT JOIN users u ON u.id = d.user_id WHERE d.state = 'review' OR (d.state = 'sending' AND d.error IS NOT NULL) ORDER BY d.created_at LIMIT 100`,
  ]);
  return { claims, redemptions: money };
}));
const decision = z.object({ approve: z.boolean(), reason: z.string().trim().max(200).optional() });
rewardAdminRoutes.post('/admin/rewards/claims/:id', route(async (c, admin) => {
  const b = decision.parse(await c.req.json());
  const ok = await getSql().begin((tx) => (b.approve ? approve(tx, id(c), { checkedBy: 'admin' }) : reject(tx, id(c), b.reason || 'not_approved')));
  if (!ok) throw new ApiError('NOT_FOUND');
  await log(admin, b.approve ? 'claim_approve' : 'claim_reject', id(c), { reason: b.reason });
  forgetCampaigns();
  return { ok };
}));
rewardAdminRoutes.post('/admin/rewards/redemptions/:id', route(async (c, admin) => {
  const b = decision.parse(await c.req.json());
  if (!(await decideRedemption(id(c), b.approve, b.reason))) throw new ApiError('NOT_FOUND');
  await log(admin, b.approve ? 'redemption_approve' : 'redemption_reject', id(c), { reason: b.reason });
  return { ok: true };
}));

rewardAdminRoutes.get('/admin/rewards/people', route(async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 60).replace(/[%_\\]/g, '');
  const like = `%${q}%`;
  return { people: await getSql()`
    SELECT r.user_id AS id, u.display_name AS name, u.email, r.x_username AS "xUsername", r.blocked, r.blocked_reason AS "blockedReason", r.last_value_usd6::text AS "valueUsd6", r.created_at AS "joinedAt",
      (COALESCE(l.balance, 0) + COALESCE(d.redeemed, 0))::text AS "earnedPoints", COALESCE(l.balance, 0)::text AS "balancePoints", COALESCE(d.to_claim, 0)::text AS "toClaimUsd6", COALESCE(d.claimed, 0)::text AS "claimedUsd6"
    FROM reward_users r JOIN users u ON u.id = r.user_id
    LEFT JOIN (SELECT user_id, sum(points) AS balance FROM reward_ledger GROUP BY 1) l ON l.user_id = r.user_id
    LEFT JOIN (SELECT user_id, sum(usd6) FILTER (WHERE state IN ('review', 'claimable', 'sending')) AS to_claim, sum(usd6) FILTER (WHERE state = 'claimed') AS claimed, sum(points) FILTER (WHERE state <> 'rejected') AS redeemed FROM reward_redemptions GROUP BY 1) d ON d.user_id = r.user_id
    WHERE ${q ? getSql()`(u.email ILIKE ${like} OR u.display_name ILIKE ${like} OR r.x_username ILIKE ${like})` : getSql()`true`} ORDER BY COALESCE(l.balance, 0) + COALESCE(d.redeemed, 0) DESC, r.created_at LIMIT 100` };
}));
rewardAdminRoutes.get('/admin/rewards/people/:id', route(async (c) => {
  const sql = getSql(), uid = id(c);
  const [who] = await sql`SELECT u.id, u.display_name AS name, u.email, u.privy_did AS login, u.evm_address AS wallet, u.created_at AS "joinedAt", r.blocked, r.blocked_reason AS "blockedReason", r.x_username AS "xUsername", r.last_value_usd6::text AS "valueUsd6", r.last_read_at AS "readAt",
    (SELECT count(*) FROM users f WHERE f.referred_by = u.id)::int AS friends FROM users u JOIN reward_users r ON r.user_id = u.id WHERE u.id = ${uid}::uuid`;
  if (!who) throw new ApiError('NOT_FOUND');
  const [t, h, claims, money, invites] = await Promise.all([
    totals(uid), history(uid, c.req.query('cursor')),
    sql`SELECT r.id, c.title, r.action, r.state, r.points::text, r.reason, r.evidence, r.created_at AS at, h.state AS "holdState", h.ok_seconds::text AS "okSeconds", h.need_seconds::text AS "needSeconds" FROM reward_claims r JOIN reward_campaigns c ON c.id = r.campaign_id LEFT JOIN reward_holds h ON h.claim_id = r.id WHERE r.user_id = ${uid}::uuid ORDER BY r.created_at DESC LIMIT 100`,
    sql<Redemption[]>`SELECT * FROM reward_redemptions WHERE user_id = ${uid}::uuid ORDER BY created_at DESC LIMIT 100`,
    sql<{ campaign_id: string }[]>`SELECT campaign_id FROM reward_invites WHERE user_id = ${uid}::uuid`,
  ]);
  return { who, totals: t, history: h, claims, redemptions: money.map((r) => ({ ...redemptionJson(r), checks: r.checks, error: r.error })), invitedTo: invites.map((i) => i.campaign_id) };
}));
rewardAdminRoutes.post('/admin/rewards/people/:id', route(async (c, admin) => {
  const uid = id(c), sql = getSql();
  const b = z.object({ blocked: z.boolean().optional(), adjustPoints: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0).optional(), note: z.string().trim().max(200).optional(), inviteTo: z.string().uuid().optional() }).strict()
    .refine((v) => v.adjustPoints === undefined || !!v.note, { path: ['note'], message: 'Say why' }).parse(await c.req.json());
  await sql.begin(async (tx) => {
    if (!(await tx`SELECT 1 FROM reward_users WHERE user_id = ${uid}::uuid FOR UPDATE`).length) throw new ApiError('NOT_FOUND');
    if (b.blocked !== undefined) await tx`UPDATE reward_users SET blocked = ${b.blocked}, blocked_reason = ${b.blocked ? b.note ?? 'admin' : null} WHERE user_id = ${uid}::uuid`;
    if (b.adjustPoints) {
      await tx`INSERT INTO reward_ledger (user_id, kind, points, note) VALUES (${uid}::uuid, 'adjust', ${b.adjustPoints}, ${b.note!})`;
      if (b.adjustPoints > 0) await notice(tx, uid, 'reward_earned', { points: b.adjustPoints, title: b.note });
    }
    if (b.inviteTo) await tx`INSERT INTO reward_invites (campaign_id, user_id) VALUES (${b.inviteTo}::uuid, ${uid}::uuid) ON CONFLICT DO NOTHING`;
  });
  await log(admin, 'person', uid, b);
  forgetCampaigns();
  return { ok: true };
}));

rewardAdminRoutes.post('/admin/rewards/x/connect', route(async (c, admin) => {
  // X itself also refuses any address that isn't listed in our app there.
  const { redirectUri } = z.object({ redirectUri: z.string().max(200).regex(/^(https:\/\/[a-z0-9.-]+|http:\/\/localhost:\d+)\/admin\/rewards\/x$/) }).parse(await c.req.json());
  return { url: connectUrl(admin, redirectUri) };
}));
rewardAdminRoutes.post('/admin/rewards/x/finish', route(async (c, admin) => {
  const { code, state } = z.object({ code: z.string().min(1).max(1000), state: z.string().min(1).max(1000) }).parse(await c.req.json());
  const username = await finishConnect(admin, code, state);
  forgetXError();
  // People who waited a day while X wasn't answering get checked too.
  await getSql()`UPDATE reward_claims SET state = 'pending', next_check_at = now() WHERE state = 'review' AND reason = 'x_down'`;
  nudgeRewards(new Date());
  await log(admin, 'x_connect', username);
  return { username };
}));

rewardAdminRoutes.get('/admin/rewards/pool', route(async (_c, _admin, wallet) => poolDesk(wallet)));
rewardAdminRoutes.post('/admin/rewards/pool/action', route(async (c, _admin, wallet) => buildPoolAction(poolAction.parse(await c.req.json()), wallet)));
rewardAdminRoutes.post('/admin/rewards/pool/sent', route(async (c, admin, wallet) => {
  const { txHash } = z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) }).parse(await c.req.json());
  const { action, detail } = await readPoolTx(txHash, wallet);
  if (!(await getSql()`SELECT 1 FROM reward_admin_log WHERE action = ${action} AND target = ${txHash}`).length) await log(admin, action, txHash, detail);
  return { ok: true };
}));

rewardAdminRoutes.post('/admin/rewards/run', route(async (_c, admin) => {
  const next = await runRewards();
  await log(admin, 'run', null);
  forgetCampaigns();
  return { ok: true, busy: !next };
}));
rewardAdminRoutes.post('/admin/rewards/reconcile', route(async (_c, admin) => {
  const r = await reconcile();
  await log(admin, 'reconcile', null, r);
  return r;
}));

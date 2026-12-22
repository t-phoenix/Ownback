/** Rewards for signed-in users (backend/api-contract.md § Rewards, docs/20). */
import { createHash } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { getSql } from '../db/client.js';
import { assertIdempotencyKey, jsonError, requireCsrf, requireUser, withIdempotency, type AuthedUser } from '../lib/http.js';
import { resolvePrivyIdentity } from '../lib/privy.js';
import { requireRewards } from '../lib/rewards/config.js';
import { claimCampaign, linkX, syncActions } from '../lib/rewards/earn.js';
import { readWallet } from '../lib/rewards/holds.js';
import { claimRedemption, redeem } from '../lib/rewards/redeem.js';
import { ensureUser } from '../lib/rewards/store.js';
import { forgetCampaigns, history, leaderboard, redemptionJson, rewardsPage } from '../lib/rewards/view.js';
import { nudgeRewards } from '../lib/rewards/worker.js';
import { ApiError } from '../shared/errors.js';

export const rewardRoutes = new Hono();

const route = (run: (c: Context, user: AuthedUser) => Promise<unknown>) => async (c: Context) => {
  try {
    requireRewards();
    requireCsrf(c);
    c.header('Cache-Control', 'no-store');
    return c.json((await run(c, await requireUser(c))) as object);
  } catch (e) {
    return jsonError(c, e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);
  }
};
const token = z.string().min(1).max(5000);
const id = (c: Context) => z.string().uuid().parse(c.req.param('id'));

rewardRoutes.get('/rewards', route((_c, user) => rewardsPage(user)));
rewardRoutes.get('/rewards/history', route((c, user) => history(user.id, c.req.query('cursor'))));
rewardRoutes.get('/rewards/leaderboard', route((_c, user) => leaderboard(user.id, 100)));

const READ_EVERY_MS = 3_600_000, SYNC_EVERY_MS = 20_000;
const synced = new Map<string, number>();
/** Opening Rewards books new receipts and buys at once, and reads the wallet at most hourly. `check`: the person tapped Check again, so read it now. */
rewardRoutes.post('/rewards/refresh', route(async (c, user) => {
  const { check } = z.object({ check: z.boolean().optional() }).parse(await c.req.json().catch(() => ({})));
  const now = Date.now();
  if (!check && now - (synced.get(user.id) ?? 0) < SYNC_EVERY_MS) return { changed: false };
  synced.set(user.id, now);
  for (const [k, at] of synced) if (now - at > SYNC_EVERY_MS) synced.delete(k);
  const u = await ensureUser(getSql(), user.id);
  let changed = (await syncActions(user.id)) > 0;
  const [due] = await getSql()<{ n: number }[]>`SELECT count(*)::int AS n FROM reward_holds WHERE subject_id = ${user.id}::uuid AND state IN ('waiting', 'active', 'below') AND (checked_at IS NULL OR checked_at < now() - ${check ? '20 seconds' : '1 hour'}::interval OR next_check_at <= now())`;
  if (due!.n || !u.last_read_at || now - u.last_read_at.getTime() > READ_EVERY_MS) {
    await readWallet(user.id); changed = true;
    if (check && (await getSql()`SELECT 1 FROM reward_holds WHERE subject_id = ${user.id}::uuid AND state IN ('waiting', 'active', 'below') AND (checked_at IS NULL OR checked_at < now() - interval '1 minute') LIMIT 1`).length) throw new ApiError('UPSTREAM');
  }
  if (changed) forgetCampaigns();
  return { changed };
}));

rewardRoutes.post('/rewards/x/link', route(async (c, user) => {
  const { accessToken } = z.object({ accessToken: token }).parse(await c.req.json());
  const who = await resolvePrivyIdentity(accessToken);
  const [u] = await getSql()<{ privy_did: string | null }[]>`SELECT privy_did FROM users WHERE id = ${user.id}::uuid`;
  if (!u?.privy_did || u.privy_did !== who.did) throw new ApiError('AUTH_INVALID');
  const username = await linkX(user.id, who);
  forgetCampaigns();
  return { username };
}));

rewardRoutes.post('/rewards/campaigns/:id/claim', route(async (c, user) => {
  const body = z.object({ action: z.string().max(20).optional(), url: z.string().max(500).optional(), auto: z.boolean().optional() }).parse(await c.req.json().catch(() => ({})));
  const r = await claimCampaign(user.id, id(c), body);
  forgetCampaigns();
  if (r.state === 'pending') nudgeRewards(new Date(Date.now() + 65_000));
  return { state: r.state };
}));

rewardRoutes.post('/rewards/redeem', route(async (c, user) => {
  const key = assertIdempotencyKey(c);
  const b = z.object({ points: z.number().int().min(10).max(10_000_000), accessToken: token }).parse(await c.req.json());
  return withIdempotency(user.id, key, createHash('sha256').update(`redeem:${b.points}`).digest('hex'), async () => redemptionJson(await redeem(user.id, BigInt(b.points), b.accessToken, key)));
}));

rewardRoutes.post('/rewards/redemptions/:id/claim', route(async (c, user) => {
  const { accessToken } = z.object({ accessToken: token }).parse(await c.req.json());
  const r = await claimRedemption(user.id, id(c), accessToken);
  if (r.state === 'sending') nudgeRewards(new Date(Date.now() + 130_000));
  return redemptionJson(r);
}));

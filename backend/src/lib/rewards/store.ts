/** Campaign rules, claims and the points ledger (docs/20). Every award goes through `fileClaim` and `approve`. */
import type { Sql, TransactionSql } from 'postgres';
import { getSql } from '../../db/client.js';
import { ApiError } from '../../shared/errors.js';
import type { RewardClaimState, RewardKind, RewardStatus } from '../../shared/states.js';
import { newId } from '../ids.js';
import { keyed, type Tier } from './config.js';

export type Q = Sql | TransactionSql;

export type Settings = {
  redeem_open: boolean; min_redeem_points: string; auto_approve_usd6: string; user_daily_usd6: string; total_daily_usd6: string;
  min_account_age_days: number; pool_warn_usd6: string; checks_per_day: number; grace_hours: number; leaderboard_on: boolean; tiers: Tier[];
  alerts: Record<string, string>;
};
export async function settings(q: Q = getSql()): Promise<Settings> {
  const [s] = await q<Settings[]>`SELECT * FROM reward_settings WHERE id = 1`;
  return s!;
}

export type Campaign = {
  id: string; kind: RewardKind; title: string; body: string; status: RewardStatus; hidden: boolean; points: string;
  max_users: number | null; max_points: string | null; per_user: number; per: 'once' | 'day' | 'week' | 'month';
  invite_only: boolean; tier_bonus: boolean; params: Record<string, unknown>; starts_at: Date; ends_at: Date | null; sort: number;
};
export type Claim = { id: string; campaign_id: string; user_id: string; action: string; ref: string; state: RewardClaimState; points: string; reason: string | null; evidence: Record<string, unknown>; checks: number };

export const unavailable = (reason: string) => new ApiError('REWARD_UNAVAILABLE', { reason });

/** Why nobody can start this campaign now, or null. */
export function closedReason(c: Campaign, now = new Date()): string | null {
  if (c.status === 'paused') return 'paused';
  if (c.status !== 'live' || (c.ends_at && c.ends_at <= now)) return 'ended';
  return c.starts_at > now ? 'not_started' : null;
}

/** Start of the UTC day, week (Monday) or month `at` falls in; null for `once`. */
export function periodStart(per: Campaign['per'], at: Date): Date | null {
  if (per === 'once') return null;
  const d = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), per === 'month' ? 1 : at.getUTCDate()));
  if (per === 'week') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}
export function periodEnd(per: Campaign['per'], start: Date): Date {
  const d = new Date(start);
  if (per === 'month') d.setUTCMonth(d.getUTCMonth() + 1); else d.setUTCDate(d.getUTCDate() + (per === 'week' ? 7 : 1));
  return d;
}

/** First visit: remember this login. A login that was here before under a deleted account is blocked until an admin looks. */
export async function ensureUser(q: Q, userId: string): Promise<{ blocked: boolean; blocked_reason: string | null; x_id: string | null; x_username: string | null; last_value_usd6: string | null; last_read_at: Date | null }> {
  type Row = Awaited<ReturnType<typeof ensureUser>>;
  const [have] = await q<Row[]>`SELECT * FROM reward_users WHERE user_id = ${userId}::uuid`;
  if (have) return have;
  const [u] = await q<{ login: string | null }[]>`SELECT COALESCE(privy_did, 'seed:' || lower(evm_address)) AS login FROM users WHERE id = ${userId}::uuid`;
  if (!u) throw new ApiError('UNAUTHENTICATED');
  const back = !!u.login && !(await bindIdentity(q, 'login', u.login, userId));
  await q`INSERT INTO reward_users (user_id, blocked, blocked_reason) VALUES (${userId}::uuid, ${back}, ${back ? 'returned' : null}) ON CONFLICT DO NOTHING`;
  const [row] = await q<Row[]>`SELECT * FROM reward_users WHERE user_id = ${userId}::uuid`;
  return row!;
}

/** False when that X or login identity already belongs to another account, or to a deleted one. */
export async function bindIdentity(q: Q, provider: 'x' | 'login', id: string, userId: string): Promise<boolean> {
  const hash = keyed(`${provider}:${id}`);
  await q`INSERT INTO reward_identities (provider, hash, user_id) VALUES (${provider}, ${hash}, ${userId}::uuid) ON CONFLICT DO NOTHING`;
  const [r] = await q<{ user_id: string | null }[]>`SELECT user_id FROM reward_identities WHERE provider = ${provider} AND hash = ${hash}`;
  return r?.user_id === userId;
}

/** Best tier whose average holds over its days, with readings on at least 80% of them. */
export async function tierOf(q: Q, userId: string, tiers: Tier[]): Promise<Tier | null> {
  if (!tiers.length) return null;
  const longest = Math.max(...tiers.map((t) => t.days));
  const days = await q<{ ago: number; avg: string }[]>`
    SELECT ((now() AT TIME ZONE 'utc')::date - (at AT TIME ZONE 'utc')::date)::int AS ago, floor(avg(value_usd6))::text AS avg
    FROM reward_readings WHERE user_id = ${userId}::uuid AND at > now() - make_interval(days => ${longest + 1}) GROUP BY 1`;
  return pickTier(tiers, days.map((d) => ({ ago: d.ago, avg: BigInt(d.avg) })));
}
export function pickTier(tiers: Tier[], days: { ago: number; avg: bigint }[]): Tier | null {
  const met = tiers.filter((t) => {
    const seen = days.filter((d) => d.ago < t.days);
    return seen.length > 0 && seen.length * 10 >= t.days * 8 && seen.reduce((s, d) => s + d.avg, 0n) / BigInt(seen.length) >= BigInt(t.minUsd6);
  });
  return met.sort((a, b) => b.multBps - a.multBps)[0] ?? null;
}

export type NewClaim = {
  action?: string; ref: string; state: 'pending' | 'review' | 'approved'; points?: number; occurredAt?: Date;
  evidence?: Record<string, unknown>; nextCheckAt?: Date | null; reason?: string;
};
/**
 * Takes a spot in a campaign. The campaign row is locked, so two people can't both take the last spot and one
 * person can't pass their own limit with parallel requests. Filing the same thing twice returns the first claim.
 */
export async function fileClaim(tx: TransactionSql, campaignId: string, userId: string, n: NewClaim): Promise<{ claim: Claim; fresh: boolean }> {
  const [c] = await tx<Campaign[]>`SELECT * FROM reward_campaigns WHERE id = ${campaignId}::uuid FOR UPDATE`;
  if (!c) throw new ApiError('NOT_FOUND');
  const action = n.action ?? 'done';
  const [old] = await tx<Claim[]>`SELECT * FROM reward_claims WHERE campaign_id = ${c.id}::uuid AND user_id = ${userId}::uuid AND action = ${action} AND ref = ${n.ref}`;
  if (old && old.state !== 'rejected') return { claim: old, fresh: false };

  const closed = closedReason(c);
  if (closed) throw unavailable(closed);
  const u = await ensureUser(tx, userId);
  if (u.blocked) throw unavailable('blocked');
  if (c.invite_only && !(await tx`SELECT 1 FROM reward_invites WHERE campaign_id = ${c.id}::uuid AND user_id = ${userId}::uuid`).length) throw unavailable('invite_only');

  const at = n.occurredAt ?? new Date();
  const from = periodStart(c.per, at);
  const [mine] = await tx<{ n: number; ever: number }[]>`
    SELECT count(*) FILTER (WHERE ${from ? tx`occurred_at >= ${from} AND occurred_at < ${periodEnd(c.per, from)}` : tx`true`})::int AS n, count(*)::int AS ever
    FROM reward_claims WHERE campaign_id = ${c.id}::uuid AND user_id = ${userId}::uuid AND action = ${action} AND state <> 'rejected'`;
  if (mine!.n >= c.per_user) throw unavailable('limit');

  let points = BigInt(n.points ?? c.points);
  if (points <= 0n) throw unavailable('ended');
  let tier: Tier | null = null;
  if (c.tier_bonus) {
    tier = await tierOf(tx, userId, (await settings(tx)).tiers);
    if (tier) points = (points * BigInt(tier.multBps)) / 10_000n;
  }
  const [used] = await tx<{ users: number; points: string; here: boolean }[]>`
    SELECT count(DISTINCT user_id)::int AS users, COALESCE(sum(points), 0)::text AS points, COALESCE(bool_or(user_id = ${userId}::uuid), false) AS here
    FROM reward_claims WHERE campaign_id = ${c.id}::uuid AND state <> 'rejected'`;
  if (c.max_users != null && !used!.here && used!.users >= c.max_users) throw unavailable('full');
  if (c.max_points != null && BigInt(used!.points) + points > BigInt(c.max_points)) throw unavailable('budget');

  const evidence = { ...n.evidence, ...(tier ? { tier: tier.name } : {}) };
  const state = n.state === 'approved' ? 'pending' : n.state; // approve() below is the only place points are given
  const [claim] = await tx<Claim[]>`
    INSERT INTO reward_claims (id, campaign_id, user_id, action, ref, state, points, evidence, reason, next_check_at, occurred_at)
    VALUES (${newId()}::uuid, ${c.id}::uuid, ${userId}::uuid, ${action}, ${n.ref}, ${state}, ${points.toString()}::bigint, ${tx.json(evidence as never)}, ${n.reason ?? null}, ${n.nextCheckAt ?? null}, ${at})
    ON CONFLICT (campaign_id, user_id, action, ref) DO UPDATE SET
      state = excluded.state, points = excluded.points, evidence = excluded.evidence, reason = excluded.reason,
      next_check_at = excluded.next_check_at, occurred_at = excluded.occurred_at, checks = 0, decided_at = NULL, created_at = now()
    RETURNING *`;
  if (n.state === 'approved') await approve(tx, claim!.id);
  return { claim: claim!, fresh: true };
}

/** Gives the points. Safe to call twice: the ledger takes one `earn` row per claim. */
export async function approve(tx: TransactionSql, claimId: string, evidence: Record<string, unknown> = {}): Promise<boolean> {
  const [c] = await tx<(Claim & { title: string })[]>`
    UPDATE reward_claims r SET state = 'approved', reason = NULL, next_check_at = NULL, decided_at = now(), evidence = r.evidence || ${tx.json(evidence as never)}
    FROM reward_campaigns k WHERE r.id = ${claimId}::uuid AND k.id = r.campaign_id AND r.state IN ('pending', 'review') RETURNING r.*, k.title`;
  if (!c) return false;
  await tx`INSERT INTO reward_ledger (user_id, kind, points, claim_id) VALUES (${c.user_id}::uuid, 'earn', ${c.points}::bigint, ${c.id}::uuid)`;
  await notice(tx, c.user_id, 'reward_earned', { points: c.points, title: c.title });
  return true;
}

export async function reject(tx: TransactionSql, claimId: string, reason: string, tell = true): Promise<boolean> {
  const [c] = await tx<(Claim & { title: string })[]>`
    UPDATE reward_claims r SET state = 'rejected', reason = ${reason}, next_check_at = NULL, decided_at = now()
    FROM reward_campaigns k WHERE r.id = ${claimId}::uuid AND k.id = r.campaign_id AND r.state IN ('pending', 'review') RETURNING r.*, k.title`;
  if (!c) return false;
  await tx`DELETE FROM reward_holds WHERE claim_id = ${c.id}::uuid`;
  if (tell) await notice(tx, c.user_id, 'reward_rejected', { title: c.title, reason });
  return true;
}

/** Shows in Activity. Never holds an address, email or shop name. */
export async function notice(q: Q, userId: string, kind: string, payload: Record<string, unknown>) {
  await q`INSERT INTO events (id, user_id, kind, payload, link, created_at) VALUES (${newId()}::uuid, ${userId}::uuid, ${kind}, ${q.json(payload as never)}, '/rewards', now())`;
}

export async function balanceOf(q: Q, userId: string): Promise<bigint> {
  const [r] = await q<{ n: string }[]>`SELECT COALESCE(sum(points), 0)::text AS n FROM reward_ledger WHERE user_id = ${userId}::uuid`;
  return BigInt(r!.n);
}

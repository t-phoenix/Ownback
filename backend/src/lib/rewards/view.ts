/** What the Rewards page and the admin pages read (docs/20). */
import { getSql } from '../../db/client.js';
import { EXPLORER } from '../../shared/chains.js';
import { assetDisplayName } from '../asset-name.js';
import type { AuthedUser } from '../http.js';
import { POINTS_PER_USD, xActions, type XAction } from './config.js';
import type { Redemption } from './redeem.js';
import { closedReason, ensureUser, periodStart, settings, tierOf, type Campaign, type Claim } from './store.js';

type Counted = Campaign & { taken: number; done: number; running: number; points_out: string };
let cached: { at: number; rows: Counted[] } | null = null;
/** Campaigns with their counts. The same for everyone, so one read serves all visitors for 15 s. */
export async function campaigns(fresh = false): Promise<Counted[]> {
  if (!fresh && cached && Date.now() - cached.at < 15_000) return cached.rows;
  const rows = await getSql()<Counted[]>`
    SELECT c.*, COALESCE(n.taken, 0)::int AS taken, COALESCE(n.done, 0)::int AS done, COALESCE(n.running, 0)::int AS running, COALESCE(n.points_out, 0)::text AS points_out
    FROM reward_campaigns c LEFT JOIN (SELECT campaign_id, count(DISTINCT user_id) AS taken, count(*) FILTER (WHERE state = 'approved') AS done, count(DISTINCT user_id) FILTER (WHERE state <> 'approved') AS running, sum(points) AS points_out
      FROM reward_claims WHERE state <> 'rejected' GROUP BY 1) n ON n.campaign_id = c.id ORDER BY c.sort, c.created_at`;
  cached = { at: Date.now(), rows: [...rows] };
  return cached.rows;
}
export const forgetCampaigns = () => { cached = null; board = null; };

/** Names are hidden: one letter, never the email name it comes from. */
export const mask = (name: string) => `${(name.trim()[0] ?? 'O').toUpperCase()}•••`;
let board: { at: number; rows: { user_id: string; name: string; points: string }[] } | null = null;
/** shortcut: everyone's totals in memory for 60 s; past ~20,000 earners keep a running total per user. */
async function ranking() {
  if (board && Date.now() - board.at < 60_000) return board.rows;
  const rows = await getSql()<{ user_id: string; name: string; points: string }[]>`
    SELECT l.user_id, u.display_name AS name, sum(l.points)::text AS points FROM reward_ledger l JOIN users u ON u.id = l.user_id JOIN reward_users r ON r.user_id = l.user_id AND NOT r.blocked
    WHERE l.kind = 'earn' GROUP BY 1, 2 ORDER BY sum(l.points) DESC, l.user_id`;
  board = { at: Date.now(), rows: [...rows] };
  return board.rows;
}
export async function leaderboard(userId: string, n: number) {
  const rows = await ranking();
  const i = rows.findIndex((r) => r.user_id === userId);
  return {
    total: rows.length,
    rows: rows.slice(0, n).map((r, k) => ({ rank: k + 1, name: mask(r.name), points: r.points, ...(r.user_id === userId ? { me: true } : {}) })),
    ...(i >= 0 ? { me: { rank: i + 1, points: rows[i]!.points } } : {}),
  };
}

export async function totals(userId: string) {
  const [t] = await getSql()<{ earned: string; balance: string; pending: string; redeemed: string; to_claim: string; in_review: string; claimed: string }[]>`
    SELECT (COALESCE(sum(points), 0) + r.redeemed)::text AS earned, COALESCE(sum(points), 0)::text AS balance,
      (SELECT COALESCE(sum(points), 0) FROM reward_claims WHERE user_id = ${userId}::uuid AND state IN ('pending', 'review'))::text AS pending,
      r.redeemed::text, r.to_claim::text, r.in_review::text, r.claimed::text
    FROM (SELECT COALESCE(sum(points) FILTER (WHERE state <> 'rejected'), 0) AS redeemed, COALESCE(sum(usd6) FILTER (WHERE state IN ('claimable', 'sending')), 0) AS to_claim,
      COALESCE(sum(usd6) FILTER (WHERE state = 'review'), 0) AS in_review, COALESCE(sum(usd6) FILTER (WHERE state = 'claimed'), 0) AS claimed FROM reward_redemptions WHERE user_id = ${userId}::uuid) r
    LEFT JOIN reward_ledger l ON l.user_id = ${userId}::uuid GROUP BY r.redeemed, r.to_claim, r.in_review, r.claimed`;
  const redeemable = BigInt(t!.balance) > 0n ? (BigInt(t!.balance) / 10n) * 10n : 0n;
  return { earnedPoints: t!.earned, balancePoints: t!.balance, redeemablePoints: redeemable.toString(), pendingPoints: t!.pending, redeemedPoints: t!.redeemed, reviewUsd6: t!.in_review, toClaimUsd6: t!.to_claim, claimedUsd6: t!.claimed };
}

type HoldRow = Claim & { created_at: Date; occurred_at: Date; h_state: string | null; ok_seconds: string | null; need_seconds: string | null; min_raw: string | null; value_raw: string | null; asset_id: string | null; low_since: Date | null; last_ok_at: Date | null; checked_at: Date | null; own: boolean | null };
/** A friend's money is theirs to know: for invites only the state and the days are shown. */
function holdJson(r: HoldRow, graceHours: number) {
  if (!r.h_state) return undefined;
  const need = Number(r.need_seconds), ok = Number(r.ok_seconds);
  const min = BigInt(r.min_raw!), value = r.value_raw === null ? null : BigInt(r.value_raw);
  return {
    state: r.h_state, okSeconds: ok, needSeconds: need,
    ...(r.h_state === 'active' && r.last_ok_at ? { finishAt: new Date(r.last_ok_at.getTime() + (need - ok) * 1000).toISOString() } : {}),
    ...(r.h_state === 'below' && r.low_since ? { topUpBy: new Date(r.low_since.getTime() + graceHours * 3_600_000).toISOString() } : {}),
    ...(r.checked_at ? { checkedAt: r.checked_at.toISOString() } : {}),
    ...(r.asset_id ? { asset: assetDisplayName(r.asset_id) } : { minUsd6: min.toString(), ...(value !== null && r.own ? { valueUsd6: value.toString(), addUsd6: (min > value ? min - value : 0n).toString() } : {}) }),
  };
}

const stateJson = (c: Claim | undefined) => (c ? { state: c.state, ...(c.reason ? { reason: c.reason } : {}) } : {});

export function redemptionJson(r: Redemption) {
  return { id: r.id, points: r.points, usd6: r.usd6, state: r.state, at: r.created_at.toISOString(), ...(r.claimed_at ? { claimedAt: r.claimed_at.toISOString() } : {}), ...(r.tx_hash && r.state === 'claimed' ? { txUrl: EXPLORER.arcTx(r.tx_hash) } : {}), ...(r.reason ? { reason: r.reason } : {}) };
}

export async function rewardsPage(user: AuthedUser) {
  const sql = getSql();
  const [u, s, all] = await Promise.all([ensureUser(sql, user.id), settings(), campaigns()]);
  const [t, mine, invites, open, tier, top] = await Promise.all([
    totals(user.id),
    sql<HoldRow[]>`SELECT r.*, h.state AS h_state, h.ok_seconds, h.need_seconds, h.min_raw, h.value_raw, h.asset_id, h.low_since, h.last_ok_at, h.checked_at, h.subject_id = r.user_id AS own
      FROM reward_claims r LEFT JOIN reward_holds h ON h.claim_id = r.id WHERE r.user_id = ${user.id}::uuid ORDER BY r.created_at DESC LIMIT 500`,
    sql<{ campaign_id: string }[]>`SELECT campaign_id FROM reward_invites WHERE user_id = ${user.id}::uuid`,
    sql<Redemption[]>`SELECT * FROM reward_redemptions WHERE user_id = ${user.id}::uuid AND state IN ('review', 'claimable', 'sending') ORDER BY created_at DESC`,
    tierOf(sql, user.id, s.tiers),
    s.leaderboard_on ? leaderboard(user.id, 5) : null,
  ]);
  const now = new Date();
  const invited = new Set(invites.map((i) => i.campaign_id));
  const list = all.flatMap((c) => {
    const claims = mine.filter((m) => m.campaign_id === c.id);
    const held = claims.filter((m) => m.state !== 'rejected');
    const running = held.some((m) => m.state !== 'approved');
    const why = closedReason(c, now);
    if (c.status === 'draft' || (c.hidden && !running) || (c.invite_only && !invited.has(c.id) && !held.length) || (why === 'ended' && !running)) return [];
    const from = periodStart(c.per, now);
    const inPeriod = held.filter((m) => !from || m.occurred_at >= from);
    const latest = claims[0];
    const spots = c.max_users != null ? { max: c.max_users, left: Math.max(0, c.max_users - c.taken) } : undefined;
    const p = c.params as { handle?: string; postUrl?: string; minUsd6?: string; days?: number; actions?: Partial<Record<XAction, number>> };
    const steps = p.actions ? xActions.flatMap((a) => (p.actions![a] ? [{ action: a, points: String(p.actions![a]), ...stateJson(claims.find((m) => m.action === a)) }] : [])) : undefined;
    const next = steps ? Math.min(...steps.map((x) => Number(x.points))) : Number(c.points);
    const spent = c.max_points != null && BigInt(c.points_out) + BigInt(next) > BigInt(c.max_points); // no points left to give
    const status = why ? (why === 'not_started' ? 'soon' : why) : (spots?.left === 0 || spent) && !held.length ? 'full' : 'live';
    return [{
      id: c.id, kind: c.kind, title: c.title, body: c.body, points: steps ? String(steps.reduce((n, x) => n + Number(x.points), 0)) : c.points, status, tierBonus: c.tier_bonus, inviteOnly: c.invite_only,
      ...(spots ? { spots } : {}), ...(c.ends_at ? { endsAt: c.ends_at.toISOString() } : {}), ...(why === 'not_started' ? { startsAt: c.starts_at.toISOString() } : {}),
      limit: { max: c.per_user, per: c.per, used: steps ? 0 : inPeriod.length },
      ...(p.handle ? { handle: p.handle } : {}), ...(p.postUrl ? { postUrl: p.postUrl } : {}), ...(p.minUsd6 ? { minUsd6: p.minUsd6, days: p.days } : {}), ...(steps ? { steps } : {}),
      ...(latest && !steps ? { mine: stateJson(latest) } : {}),
      holds: claims.filter((m) => m.h_state && m.state === 'pending').map((m) => ({ claimId: m.id, points: m.points, ...holdJson(m, s.grace_hours)! })),
      doneCount: held.filter((m) => m.state === 'approved').length,
      earnedPoints: held.reduce((n, m) => (m.state === 'approved' ? n + BigInt(m.points) : n), 0n).toString(),
    }];
  });
  const [friends] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM users WHERE referred_by = ${user.id}::uuid`;
  return {
    totals: t, minRedeemPoints: s.min_redeem_points, pointsPerUsd: POINTS_PER_USD.toString(), redeemOpen: s.redeem_open, blocked: u.blocked,
    tier: tier ? { name: tier.name, multBps: tier.multBps } : null, tiers: s.tiers, valueUsd6: u.last_value_usd6, ...(u.last_read_at ? { readAt: u.last_read_at.toISOString() } : {}),
    x: u.x_id ? { username: u.x_username } : null, inviteCode: user.referralCode, friends: friends!.n,
    campaigns: list, redemptions: open.map(redemptionJson), leaderboard: top,
  };
}

const PAGE = 30;
/** Every point in or out and every payment, newest first. */
export async function history(userId: string, cursor?: string) {
  const m = cursor?.match(/^([\d :.+T-]{19,40})\|([\w:-]{1,60})$/);
  const rows = await getSql()<{ id: string; at: string; kind: string; points: string | null; usd6: string | null; title: string | null; state: string | null; tx_hash: string | null; note: string | null }[]>`
    SELECT id, at::text AS at, kind, points::text, usd6::text, title, state, tx_hash, note FROM (
      SELECT 'l:' || l.id AS id, l.created_at AS at, l.kind, l.points, d.usd6, c.title, d.state, NULL::text AS tx_hash, l.note
      FROM reward_ledger l LEFT JOIN reward_claims r ON r.id = l.claim_id LEFT JOIN reward_campaigns c ON c.id = r.campaign_id LEFT JOIN reward_redemptions d ON d.id = l.redemption_id WHERE l.user_id = ${userId}::uuid
      UNION ALL SELECT 'p:' || id, claimed_at, 'claimed', NULL, usd6, NULL, state, tx_hash, NULL FROM reward_redemptions WHERE user_id = ${userId}::uuid AND state = 'claimed') x
    WHERE ${m ? getSql()`(at, id) < (${m[1]!}::text::timestamptz, ${m[2]!})` : getSql()`true`} ORDER BY x.at DESC, x.id DESC LIMIT ${PAGE + 1}`;
  const page = rows.slice(0, PAGE);
  const last = page.at(-1);
  return {
    items: page.map((r) => ({ id: r.id, at: new Date(r.at).toISOString(), kind: r.kind, ...(r.points ? { points: r.points } : {}), ...(r.usd6 ? { usd6: r.usd6 } : {}), ...(r.title ? { title: r.title } : {}), ...(r.note ? { note: r.note } : {}), ...(r.tx_hash ? { txUrl: EXPLORER.arcTx(r.tx_hash) } : {}) })),
    nextCursor: rows.length > PAGE && last ? `${last.at}|${last.id}` : null,
  };
}

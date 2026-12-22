/** Turns what people do into claims: receipts, buys, friends, X actions and links (docs/20 § Campaign kinds). */
import { getSql } from '../../db/client.js';
import { verifiedMint } from '../../shared/assets.js';
import { ApiError } from '../../shared/errors.js';
import { newId } from '../ids.js';
import type { PrivyIdentity } from '../privy.js';
import { qtyToRaw } from '../qty.js';
import { postIdOf, xActions, type XAction } from './config.js';
import { readWallet, startHold } from './holds.js';
import { approve, bindIdentity, closedReason, ensureUser, fileClaim, periodStart, reject, unavailable, type Campaign } from './store.js';
import { whoDid, type Seen } from './x-api.js';
import { xConfigured } from './x-auth.js';

const MIN = 60_000;
/** We look the moment someone says they did it, a minute later, and then after these waits. */
const X_WAITS = [5 * MIN, 30 * MIN, 360 * MIN];
const X_AGAIN_MS = 20_000; // each look costs money, so tapping Check again can't run faster than this
let who = whoDid, xReady = xConfigured;
/** Test seam. */
export function setX(d: { whoDid: typeof whoDid } | null) { who = d?.whoDid ?? whoDid; xReady = d ? async () => true : xConfigured; }

const minOf = (c: Campaign) => ({ minUsd6: BigInt(c.params.minUsd6 as string), days: c.params.days as number });
/** Something that can't earn any more (over the limit, full) is written down once, so it isn't looked at again. */
async function skip(campaignId: string, userId: string, ref: string, reason: string, at: Date) {
  await getSql()`INSERT INTO reward_claims (id, campaign_id, user_id, ref, state, points, reason, occurred_at, decided_at)
    VALUES (${newId()}::uuid, ${campaignId}::uuid, ${userId}::uuid, ${ref}, 'rejected', 0, ${reason}, ${at}, now()) ON CONFLICT DO NOTHING`;
}
async function book(campaignId: string, userId: string, ref: string, at: Date, run: () => Promise<unknown>): Promise<boolean> {
  try { await run(); return true; } catch (e) {
    if (!(e instanceof ApiError) || e.code !== 'REWARD_UNAVAILABLE') throw e;
    const why = String(e.details?.reason);
    if (why === 'limit' || why === 'full' || why === 'budget') await skip(campaignId, userId, ref, why, at);
    return false;
  }
}

/** Books new receipts, buys and invited friends for one person, or for everyone. Returns how many. */
export async function syncActions(userId?: string): Promise<number> {
  const sql = getSql();
  const me = userId ? sql`AND ru.user_id = ${userId}::uuid` : sql``;
  const live = sql`c.status = 'live' AND c.starts_at <= now() AND (c.ends_at IS NULL OR c.ends_at > now()) AND NOT ru.blocked ${me}
    AND (NOT c.invite_only OR EXISTS (SELECT 1 FROM reward_invites i WHERE i.campaign_id = c.id AND i.user_id = ru.user_id))`;
  let n = 0;

  // Someone who connected X before this campaign went live still gets it.
  const linked = await sql<{ campaign: string; user_id: string }[]>`
    SELECT c.id AS campaign, ru.user_id FROM reward_campaigns c JOIN reward_users ru ON ru.x_id IS NOT NULL
    WHERE c.kind = 'x_connect' AND ${live} AND NOT EXISTS (SELECT 1 FROM reward_claims x WHERE x.campaign_id = c.id AND x.user_id = ru.user_id) LIMIT 500`;
  for (const l of linked) if (await book(l.campaign, l.user_id, 'once', new Date(), () => sql.begin((tx) => fileClaim(tx, l.campaign, l.user_id, { ref: 'once', state: 'approved' })))) n++;

  const receipts = await sql<{ campaign: string; user_id: string; id: string; at: Date; copy: boolean }[]>`
    SELECT c.id AS campaign, p.user_id, p.id, p.created_at AS at, EXISTS (
      SELECT 1 FROM purchases q WHERE q.id <> p.id AND q.status = 'saved' AND q.purchased_on = p.purchased_on AND q.amount_local = p.amount_local
        AND q.currency = p.currency AND lower(q.shop) = lower(p.shop) AND (q.created_at, q.id) < (p.created_at, p.id)) AS copy
    FROM reward_campaigns c JOIN purchases p ON p.status = 'saved' AND p.source <> 'typed' AND p.created_at >= c.starts_at JOIN reward_users ru ON ru.user_id = p.user_id
    WHERE c.kind = 'receipt_add' AND ${live} AND NOT EXISTS (SELECT 1 FROM reward_claims x WHERE x.campaign_id = c.id AND x.user_id = p.user_id AND x.action = 'done' AND x.ref = p.id::text)
    ORDER BY p.created_at LIMIT 500`;
  for (const r of receipts) if (await book(r.campaign, r.user_id, r.id, r.at, () => sql.begin((tx) => fileClaim(tx, r.campaign, r.user_id, { ref: r.id, occurredAt: r.at, state: r.copy ? 'review' : 'approved', ...(r.copy ? { reason: 'same_receipt' } : {}) })))) n++;

  const buys = await sql<{ campaign: string; user_id: string; id: string; asset_id: string; qty: string; at: Date; days: number }[]>`
    SELECT c.id AS campaign, e.user_id, e.id, e.asset_id, e.qty::text AS qty, COALESCE(b.finished_at, b.started_at) AS at, (c.params->>'days')::int AS days
    FROM reward_campaigns c JOIN buy_entries e ON e.status = 'bought' AND e.qty > 0 AND e.spent_usd6 >= (c.params->>'minUsd6')::bigint
    JOIN buy_batches b ON b.id = e.batch_id AND COALESCE(b.finished_at, b.started_at) >= c.starts_at JOIN reward_users ru ON ru.user_id = e.user_id
    WHERE c.kind = 'buy_keep' AND ${live} AND NOT EXISTS (SELECT 1 FROM reward_claims x WHERE x.campaign_id = c.id AND x.user_id = e.user_id AND x.action = 'done' AND x.ref = e.id::text)
    ORDER BY 6 LIMIT 500`;
  for (const b of buys) {
    const m = verifiedMint(b.asset_id, 'solana');
    const raw = m ? qtyToRaw(b.qty, m.decimals) : null;
    if (!raw) continue;
    if (await book(b.campaign, b.user_id, b.id, b.at, () => startHold({ campaignId: b.campaign, userId: b.user_id, subjectId: b.user_id, ref: b.id, assetId: b.asset_id, minRaw: raw, days: b.days, since: b.at, evidence: { assetId: b.asset_id } }))) n++;
  }

  const friends = await sql<{ campaign: string; user_id: string; friend: string; at: Date; min: string; days: number }[]>`
    SELECT c.id AS campaign, ru.user_id, f.id AS friend, f.created_at AS at, c.params->>'minUsd6' AS min, (c.params->>'days')::int AS days
    FROM reward_campaigns c JOIN reward_users ru ON true JOIN users f ON f.referred_by = ru.user_id AND f.created_at >= c.starts_at
    WHERE c.kind = 'referral' AND ${live} AND NOT EXISTS (SELECT 1 FROM reward_claims x WHERE x.campaign_id = c.id AND x.user_id = ru.user_id AND x.action = 'done' AND x.ref = f.id::text)
    ORDER BY f.created_at LIMIT 500`;
  for (const f of friends) {
    if ((await ensureUser(sql, f.friend)).blocked) { await skip(f.campaign, f.user_id, f.friend, 'returned', f.at); continue; }
    if (await book(f.campaign, f.user_id, f.friend, f.at, () => startHold({ campaignId: f.campaign, userId: f.user_id, subjectId: f.friend, ref: f.friend, minRaw: BigInt(f.min), days: f.days }))) n++;
  }
  return n;
}

/** Saves the X account Privy vouches for, then pays any "Connect X" campaign. */
export async function linkX(userId: string, who: PrivyIdentity): Promise<string> {
  if (!who.x) throw new ApiError('X_NOT_LINKED');
  const x = who.x;
  const sql = getSql();
  const u = await ensureUser(sql, userId);
  if (u.x_id && u.x_id !== x.subject) throw new ApiError('X_ALREADY_USED');
  if (!(await bindIdentity(sql, 'x', x.subject, userId))) throw new ApiError('X_ALREADY_USED');
  await sql`UPDATE reward_users SET x_id = ${x.subject}, x_username = ${x.username}, x_linked_at = COALESCE(x_linked_at, now()) WHERE user_id = ${userId}::uuid`;
  await syncActions(userId);
  return x.username;
}

const looked = new Map<string, number>();
/** Back from X without saying anything: award what X can already see, and file nothing for the rest. */
async function lookX(c: Campaign, userId: string, x: { id: string; name: string | null }): Promise<'approved' | 'none'> {
  if (closedReason(c) || !(await xReady())) return 'none';
  const sql = getSql(), key = `${userId}:${c.id}`, now = Date.now();
  if (now - (looked.get(key) ?? 0) < X_AGAIN_MS) return 'none';
  looked.set(key, now);
  for (const [k, at] of looked) if (now - at > X_AGAIN_MS) looked.delete(k);
  const have = new Map((await sql<{ id: string; action: string; state: string }[]>`SELECT id, action, state FROM reward_claims WHERE campaign_id = ${c.id}::uuid AND user_id = ${userId}::uuid AND state <> 'rejected'`).map((r) => [r.action, r]));
  const points = c.params.actions as Partial<Record<XAction, number>> | undefined;
  const all: (XAction | 'follow')[] = points ? xActions.filter((a) => points[a]) : ['follow'];
  const target = points ? postIdOf(c.params.postUrl as string)! : (c.params.handle as string);
  let won = false;
  await Promise.all(all.map(async (action) => {
    const old = have.get(action);
    if (old) { if (old.state === 'pending') { await checkX(new Date(), old.id); won ||= (await stateOf(old.id)) === 'approved'; } return; }
    const seen = await who(action, target, new Set([x.id])).catch(() => null); // the button is still there
    if (!seen?.did.has(x.id)) return;
    won = (await book(c.id, userId, points ? target : 'once', new Date(), () => sql.begin((tx) => fileClaim(tx, c.id, userId, { action, points: points?.[action as XAction], ref: points ? target : 'once', state: 'approved', evidence: { x: x.name, checkedBy: 'x_api' } })))) || won;
  }));
  return won ? 'approved' : 'none';
}
const stateOf = async (claimId: string) => (await getSql()<{ state: string }[]>`SELECT state FROM reward_claims WHERE id = ${claimId}::uuid`)[0]!.state;

/** The user taps Start, "I followed", "I liked it", or sends a link. `auto`: they only came back from X. */
export async function claimCampaign(userId: string, campaignId: string, b: { action?: string; url?: string; auto?: boolean }): Promise<{ state: string; claimId?: string }> {
  const sql = getSql();
  const [c] = await sql<Campaign[]>`SELECT * FROM reward_campaigns WHERE id = ${campaignId}::uuid`;
  if (!c || c.status === 'draft') throw new ApiError('NOT_FOUND');
  const u = await ensureUser(sql, userId);
  const now = new Date();
  const period = periodStart(c.per, now)?.toISOString().slice(0, 10) ?? 'once';

  if (c.kind === 'hold') {
    const [running] = await sql<{ id: string }[]>`SELECT id FROM reward_claims WHERE campaign_id = ${c.id}::uuid AND user_id = ${userId}::uuid AND state = 'pending'`;
    if (running) return { state: 'pending', claimId: running.id };
    const { minUsd6, days } = minOf(c);
    // The second goal in the same period needs its own name; a refused one is started again under the old name.
    const [had] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM reward_claims WHERE campaign_id = ${c.id}::uuid AND user_id = ${userId}::uuid AND state <> 'rejected' AND split_part(ref, '#', 1) = ${period}`;
    const h = await startHold({ campaignId: c.id, userId, subjectId: userId, ref: had!.n ? `${period}#${had!.n + 1}` : period, minRaw: minUsd6, days });
    await readWallet(userId);
    return { state: 'pending', claimId: h.claimId };
  }
  if (c.kind === 'x_follow' || c.kind === 'x_engage') {
    if (!u.x_id) throw new ApiError('X_NOT_LINKED');
    if (b.auto) return { state: await lookX(c, userId, { id: u.x_id, name: u.x_username }) };
    const action = c.kind === 'x_follow' ? 'follow' : b.action ?? '';
    const points = c.kind === 'x_follow' ? undefined : (c.params.actions as Partial<Record<XAction, number>>)[action as XAction];
    if (c.kind === 'x_engage' && !points) throw new ApiError('VALIDATION', { issues: [{ path: 'action', message: 'Not part of this campaign' }] });
    const auto = await xReady();
    const { claim } = await sql.begin((tx) => fileClaim(tx, c.id, userId, {
      action, points, ref: c.kind === 'x_follow' ? 'once' : postIdOf(c.params.postUrl as string)!, state: auto ? 'pending' : 'review',
      evidence: { x: u.x_username }, nextCheckAt: auto ? new Date(now.getTime() + MIN) : null, ...(auto ? {} : { reason: 'no_x_keys' }),
    }));
    if (claim.state !== 'pending') return { state: claim.state, claimId: claim.id };
    await checkX(now, claim.id);
    return { state: await stateOf(claim.id), claimId: claim.id };
  }
  if (c.kind === 'link_review') {
    const url = linkOf(b.url);
    const { claim } = await sql.begin(async (tx) => {
      // The lock in fileClaim is per campaign, so take it first: two people can't both send the same link.
      await tx`SELECT 1 FROM reward_campaigns WHERE id = ${c.id}::uuid FOR UPDATE`;
      if ((await tx`SELECT 1 FROM reward_claims WHERE ref = ${url} AND user_id <> ${userId}::uuid AND state <> 'rejected' LIMIT 1`).length) throw unavailable('duplicate');
      return fileClaim(tx, c.id, userId, { ref: url, state: 'review', evidence: { url } });
    });
    return { state: claim.state, claimId: claim.id };
  }
  const closed = closedReason(c);
  if (closed) throw unavailable(closed);
  throw new ApiError('VALIDATION', { issues: [{ message: 'This one counts by itself' }] });
}

/** https only, without tracking parameters, so the same post is the same link. */
export function linkOf(raw: string | undefined): string {
  try {
    const u = new URL((raw ?? '').trim());
    if (u.protocol !== 'https:' || !u.hostname.includes('.') || u.username || u.href.length > 300) throw new Error('bad link');
    const v = u.hostname.endsWith('youtube.com') ? u.searchParams.get('v') : null;
    return `https://${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '')}${v ? `?v=${encodeURIComponent(v)}` : ''}`;
  } catch { throw new ApiError('VALIDATION', { issues: [{ path: 'url', message: 'Paste a full https link' }] }); }
}

/**
 * Checks everyone waiting on X that is due, grouped so one question answers all of them. With `only`, looks at that claim
 * right now for the person tapping: a miss then costs no try, because the planned looks still follow.
 */
export async function checkX(now = new Date(), only?: string): Promise<void> {
  const sql = getSql();
  if (!(await xReady())) { // our X sign-in ended while people waited: a person can look, and connecting again checks them by itself
    await sql`UPDATE reward_claims r SET state = 'review', reason = 'no_x_keys', next_check_at = NULL FROM reward_campaigns c WHERE c.id = r.campaign_id AND r.state = 'pending' AND c.kind IN ('x_follow', 'x_engage')`;
    return;
  }
  // Claims that waited for a person because X wasn't connected.
  if (!only) await sql`UPDATE reward_claims SET state = 'pending', reason = NULL, next_check_at = ${now} WHERE state = 'review' AND reason = 'no_x_keys'`;
  const due = await sql<{ id: string; action: string; ref: string; checks: number; x_id: string; handle: string | null; old: boolean }[]>`
    SELECT r.id, r.action, r.ref, r.checks, u.x_id, c.params->>'handle' AS handle, r.created_at < ${now}::timestamptz - interval '24 hours' AS old
    FROM reward_claims r JOIN reward_campaigns c ON c.id = r.campaign_id JOIN reward_users u ON u.user_id = r.user_id
    WHERE r.state = 'pending' AND c.kind IN ('x_follow', 'x_engage') AND u.x_id IS NOT NULL AND NOT u.blocked
      AND ${only ? sql`r.id = ${only}::uuid AND COALESCE((r.evidence->>'lookedAt')::timestamptz, 'epoch') < ${new Date(now.getTime() - X_AGAIN_MS)}` : sql`r.next_check_at <= ${now}`} LIMIT 1000`;
  const groups = new Map<string, typeof due[number][]>();
  for (const d of due) { const k = `${d.action}:${d.handle ?? d.ref}`; groups.set(k, [...(groups.get(k) ?? []), d]); }
  for (const [, rows] of groups) {
    const a = rows[0]!;
    if (only) await sql`UPDATE reward_claims SET evidence = evidence || ${sql.json({ lookedAt: now.toISOString() })} WHERE id = ${only}::uuid`;
    let seen: Seen;
    try { seen = await who(a.action as XAction | 'follow', a.handle ?? a.ref, new Set(rows.map((r) => r.x_id))); }
    catch (e) { // X is down, out of credit or refused: nobody loses a try, and after a day a person looks
      console.error('X check failed', (e as Error).message?.slice(0, 160));
      for (const r of rows) await sql`UPDATE reward_claims SET reason = 'x_down', state = ${r.old ? 'review' : 'pending'}, next_check_at = ${r.old ? null : only ? sql`next_check_at` : new Date(now.getTime() + 15 * MIN)} WHERE id = ${r.id}::uuid AND state = 'pending'`;
      continue;
    }
    for (const r of rows) {
      if (seen.did.has(r.x_id)) { await sql.begin((tx) => approve(tx, r.id, { checkedBy: 'x_api' })); continue; }
      if (only) { await sql`UPDATE reward_claims SET reason = 'x_not_yet' WHERE id = ${r.id}::uuid AND state = 'pending'`; continue; }
      const wait = X_WAITS[r.checks];
      if (wait) await sql`UPDATE reward_claims SET checks = checks + 1, next_check_at = ${new Date(now.getTime() + wait)}, reason = 'x_not_yet' WHERE id = ${r.id}::uuid AND state = 'pending'`;
      else if (seen.no.has(r.x_id)) await sql.begin((tx) => reject(tx, r.id, 'x_not_done')); // they can do it and tap again
      else await sql`UPDATE reward_claims SET state = 'review', reason = 'x_not_found', next_check_at = NULL WHERE id = ${r.id}::uuid AND state = 'pending'`;
    }
  }
}

/** Points → USDC on Arc (docs/20 § Points and money). Money leaves only through `sendOne`, and the contract refuses a second payment for the same id. */
import { createHash } from 'node:crypto';
import { getSql } from '../../db/client.js';
import { ApiError } from '../../shared/errors.js';
import { formatUsd } from '../../shared/money.js';
import type { RedemptionState } from '../../shared/states.js';
import { resolvePrivyIdentity } from '../privy.js';
import { pointsToUsd6 } from './config.js';
import { getPool, uuidOf, type PoolInfo } from './pool.js';
import { balanceOf, ensureUser, notice, settings, type Q } from './store.js';

export type Redemption = { id: string; user_id: string | null; points: string; usd6: string; to_address: string; state: RedemptionState; checks: { key: string; ok: boolean }[]; tx_hash: string | null; attempts: number; sent_at: Date | null; error: string | null; reason: string | null; created_at: Date; claimed_at: Date | null };
const closed = (reason: string, details: Record<string, unknown> = {}) => new ApiError('REDEEM_CLOSED', { reason, ...details });

let identify = resolvePrivyIdentity;
/** Test seam. */
export function setIdentify(f: typeof resolvePrivyIdentity | null) { identify = f ?? resolvePrivyIdentity; }

/** A fresh Privy sign-in for this same user, whose Arc wallet Privy still says is theirs. The address never comes from the browser. */
export async function verifyOwner(userId: string, accessToken: string): Promise<{ wallet: string }> {
  const who = await identify(accessToken);
  const [u] = await getSql()<{ privy_did: string | null; evm_address: string | null }[]>`SELECT privy_did, evm_address FROM users WHERE id = ${userId}::uuid`;
  if (!u?.privy_did || u.privy_did !== who.did) throw new ApiError('AUTH_INVALID');
  if (!u.evm_address || u.evm_address.toLowerCase() !== who.evmAddress?.toLowerCase()) throw closed('wallet');
  return { wallet: u.evm_address };
}

/** USDC we already owe: everything approved, waiting or on its way. */
export async function promised(q: Q = getSql()): Promise<bigint> {
  const [r] = await q<{ n: string }[]>`SELECT COALESCE(sum(usd6), 0)::text AS n FROM reward_redemptions WHERE state IN ('review', 'claimable', 'sending')`;
  return BigInt(r!.n);
}

let seen: { at: number; info: PoolInfo } | null = null;
/** Pool state, reused for 30 s. Null when no pool is set up; throws when Arc can't be read. */
export async function poolInfo(fresh = false): Promise<PoolInfo | null> {
  const p = getPool();
  if (!p) return null;
  if (!fresh && seen && Date.now() - seen.at < 30_000) return seen.info;
  const info = await p.info();
  seen = { at: Date.now(), info };
  return info;
}

/** The same tap always gets the same id, so a double tap or a resent request can't redeem twice. */
const idFor = (userId: string, key: string) => createHash('sha256').update(`redeem:${userId}:${key}`).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*/, '$1-$2-4$3-8$4-$5');

export async function redeem(userId: string, points: bigint, accessToken: string, key: string): Promise<Redemption> {
  if (points <= 0n || points % 10n !== 0n) throw new ApiError('VALIDATION', { issues: [{ path: 'points', message: 'Use a multiple of 10' }] });
  const { wallet } = await verifyOwner(userId, accessToken);
  const pool = await poolInfo(true).catch(() => { throw new ApiError('UPSTREAM'); });
  const usd6 = pointsToUsd6(points);
  return getSql().begin(async (tx) => {
    // One lock for all redemptions: the daily total and the pool can't be passed by parallel requests.
    await tx`SELECT 1 FROM reward_settings WHERE id = 1 FOR UPDATE`;
    const id = idFor(userId, key);
    const [same] = await tx<Redemption[]>`SELECT * FROM reward_redemptions WHERE id = ${id}::uuid`;
    if (same) return same;
    const s = await settings(tx);
    if (!s.redeem_open || !pool || pool.paused || !pool.signerOk) throw closed('off');
    const u = await ensureUser(tx, userId);
    if (u.blocked) throw new ApiError('REWARD_UNAVAILABLE', { reason: 'blocked' });
    const balance = await balanceOf(tx, userId);
    if (points < BigInt(s.min_redeem_points) || points > balance) throw new ApiError('POINTS_TOO_LOW', { balance: balance.toString(), min: s.min_redeem_points });
    const [age] = await tx<{ ok: boolean }[]>`SELECT created_at <= now() - make_interval(days => ${s.min_account_age_days}) AS ok FROM users WHERE id = ${userId}::uuid`;
    if (!age?.ok) throw closed('account_new', { days: s.min_account_age_days });
    const [today] = await tx<{ mine: string; total: string }[]>`
      SELECT COALESCE(sum(usd6) FILTER (WHERE user_id = ${userId}::uuid), 0)::text AS mine, COALESCE(sum(usd6), 0)::text AS total
      FROM reward_redemptions WHERE state <> 'rejected' AND created_at > now() - interval '24 hours'`;
    if (BigInt(today!.mine) + usd6 > BigInt(s.user_daily_usd6)) throw closed('daily_limit', { limitUsd6: s.user_daily_usd6 });
    if (BigInt(today!.total) + usd6 > BigInt(s.total_daily_usd6)) throw closed('daily_limit');
    if (usd6 > pool.maxPerPayment) throw closed('daily_limit', { limitUsd6: pool.maxPerPayment.toString() });
    if ((await promised(tx)) + usd6 > pool.balance) throw closed('pool_low');

    const checks = ['signed_in', 'own_wallet', 'not_blocked', 'account_age', 'enough_points', 'user_daily', 'total_daily', 'pool_covers'].map((key) => ({ key, ok: true }));
    const auto = usd6 <= BigInt(s.auto_approve_usd6);
    const [r] = await tx<Redemption[]>`
      INSERT INTO reward_redemptions (id, user_id, points, usd6, to_address, state, checks, approved_at)
      VALUES (${id}::uuid, ${userId}::uuid, ${points.toString()}::bigint, ${usd6.toString()}::bigint, ${wallet}, ${auto ? 'claimable' : 'review'}, ${tx.json(checks as never)}, ${auto ? new Date() : null}) RETURNING *`;
    await tx`INSERT INTO reward_ledger (user_id, kind, points, redemption_id) VALUES (${userId}::uuid, 'redeem', ${(-points).toString()}::bigint, ${r!.id}::uuid)`;
    return r!;
  });
}

export async function decideRedemption(id: string, ok: boolean, reason?: string): Promise<boolean> {
  return getSql().begin(async (tx) => {
    const [r] = await tx<Redemption[]>`
      UPDATE reward_redemptions SET state = ${ok ? 'claimable' : 'rejected'}, reason = ${ok ? null : reason ?? 'not_approved'}, approved_at = ${ok ? new Date() : null}
      WHERE id = ${id}::uuid AND state = ANY(${ok ? ['review'] : ['review', 'claimable']}) RETURNING *`;
    if (!r) return false;
    if (!ok && r.user_id) await tx`INSERT INTO reward_ledger (user_id, kind, points, redemption_id, note) VALUES (${r.user_id}::uuid, 'refund', ${r.points}::bigint, ${r.id}::uuid, ${reason ?? null})`;
    if (r.user_id) await notice(tx, r.user_id, ok ? 'reward_ready' : 'reward_rejected', ok ? { usd6: r.usd6 } : { title: `${formatUsd(BigInt(r.usd6))} redemption`, reason: 'returned' });
    return true;
  });
}

export async function claimRedemption(userId: string, id: string, accessToken: string): Promise<Redemption> {
  const { wallet } = await verifyOwner(userId, accessToken);
  const sql = getSql();
  const [r] = await sql<Redemption[]>`SELECT * FROM reward_redemptions WHERE id = ${id}::uuid AND user_id = ${userId}::uuid`;
  if (!r) throw new ApiError('NOT_FOUND');
  if (r.state === 'claimable') {
    const [s, u] = [await settings(), await ensureUser(sql, userId)];
    if (!s.redeem_open) throw closed('off');
    if (u.blocked) throw new ApiError('REWARD_UNAVAILABLE', { reason: 'blocked' });
    // Pay the wallet Privy confirms now, not the one from the day of the request.
    await sql`UPDATE reward_redemptions SET state = 'sending', to_address = ${wallet}, sent_at = now() WHERE id = ${id}::uuid AND state = 'claimable'`;
  }
  await sendOne(id).catch((e: Error) => console.error('reward payment will be retried', e.message?.slice(0, 160)));
  const [now] = await sql<Redemption[]>`SELECT * FROM reward_redemptions WHERE id = ${id}::uuid`;
  return now!;
}

/** Below this the payout key can't be sure to pay Arc's fee (about $0.005 a payment), so nothing is sent until it is topped up. */
export const MIN_KEY_GAS_USD6 = 10_000n;
const RESEND_MS = 2 * 60_000;
let queue: Promise<unknown> = Promise.resolve(); // one signer, one nonce at a time
/** Moves one `sending` payment forward. Safe to call at any time, from anywhere, after any crash. */
export function sendOne(id: string): Promise<void> {
  const run = queue.then(() => pay(id));
  queue = run.catch(() => {});
  return run;
}

async function pay(id: string): Promise<void> {
  const sql = getSql();
  const pool = getPool();
  const [r] = await sql<Redemption[]>`SELECT * FROM reward_redemptions WHERE id = ${id}::uuid AND state = 'sending'`;
  if (!r || !pool) return;
  try {
    // A resend that lost the race reverts, so only keep a hash that really paid.
    if (await pool.paid(id)) return await paidNow(id, r.tx_hash && (await pool.receipt(r.tx_hash).catch(() => null)) === 'success' ? r.tx_hash : null);
    // Already sent a moment ago: give it time before sending again.
    if (r.tx_hash && r.sent_at && Date.now() - r.sent_at.getTime() < RESEND_MS && (await pool.receipt(r.tx_hash)) === null) return;
    const info = await poolInfo(true);
    if (!info || info.paused || info.leftToday < BigInt(r.usd6) || info.balance < BigInt(r.usd6)) throw new Error(info?.paused ? 'pool_paused' : info && info.leftToday < BigInt(r.usd6) ? 'pool_day_limit' : 'pool_low');
    if (info.signerGas < MIN_KEY_GAS_USD6) throw new Error('key_no_gas');
    const tx = await pool.prepare(id, r.to_address, BigInt(r.usd6));
    // Save the hash first; if another process got here before us, the row has changed and we stop.
    const mine = await sql`UPDATE reward_redemptions SET tx_hash = ${tx.hash}, sent_at = now(), attempts = attempts + 1, error = NULL WHERE id = ${id}::uuid AND state = 'sending' AND attempts = ${r.attempts} RETURNING id`;
    if (!mine.length) return;
    await tx.send();
    for (let i = 0; i < 12; i++) {
      const got = await pool.receipt(tx.hash);
      if (got === 'reverted') throw new Error('reverted');
      if (got === 'success' && (await pool.paid(id))) return await paidNow(id, tx.hash);
      await new Promise((ok) => setTimeout(ok, 1_000));
    }
  } catch (e) {
    await sql`UPDATE reward_redemptions SET error = ${(e as Error).message?.split('\n')[0]?.replace(/0x[0-9a-f]{40,}/gi, '…').slice(0, 120) ?? 'failed'} WHERE id = ${id}::uuid AND state = 'sending'`;
    throw e;
  }
}

async function paidNow(id: string, hash: string | null) {
  await getSql().begin(async (tx) => {
    const [r] = await tx<Redemption[]>`UPDATE reward_redemptions SET state = 'claimed', tx_hash = ${hash}, claimed_at = now(), error = NULL WHERE id = ${id}::uuid AND state = 'sending' RETURNING *`;
    if (r?.user_id) await notice(tx, r.user_id, 'reward_paid', { usd6: r.usd6, ...(r.tx_hash ? { tx: r.tx_hash } : {}) });
  });
  seen = null;
}

/** Payments the contract made that our book doesn't know, for example after restoring an older copy of the database. */
export async function reconcile(): Promise<{ checked: number; fixed: number }> {
  const pool = getPool();
  if (!pool) throw closed('off');
  const events = await pool.history().catch((e: Error) => { console.error('reconcile read failed', e.message?.slice(0, 160)); throw new ApiError('UPSTREAM', { reason: 'arc' }); });
  let fixed = 0;
  for (const e of events) {
    const id = uuidOf(e.id);
    if (!id) continue;
    fixed += await getSql().begin(async (tx) => {
      const [r] = await tx<Redemption[]>`SELECT * FROM reward_redemptions WHERE id = ${id}::uuid FOR UPDATE`;
      if (r?.state === 'claimed') return 0;
      if (r) {
        await tx`UPDATE reward_redemptions SET state = 'claimed', tx_hash = ${e.txHash}, claimed_at = now(), error = NULL WHERE id = ${id}::uuid`;
        // Its points had been returned, but the money did go out.
        if (r.state === 'rejected' && r.user_id) await tx`INSERT INTO reward_ledger (user_id, kind, points, note) VALUES (${r.user_id}::uuid, 'adjust', ${(-BigInt(r.points)).toString()}::bigint, 'Paid on Arc after it was returned')`;
        return 1;
      }
      const [u] = await tx<{ id: string }[]>`SELECT id FROM users WHERE lower(evm_address) = ${e.to.toLowerCase()}`;
      const points = e.amount / 1000n || 1n;
      await tx`INSERT INTO reward_redemptions (id, user_id, points, usd6, to_address, state, tx_hash, claimed_at, reason) VALUES (${id}::uuid, ${u?.id ?? null}, ${points.toString()}::bigint, ${e.amount.toString()}::bigint, ${e.to}, 'claimed', ${e.txHash}, now(), 'from_chain')`;
      if (u) await tx`INSERT INTO reward_ledger (user_id, kind, points, redemption_id, note) VALUES (${u.id}::uuid, 'redeem', ${(-points).toString()}::bigint, ${id}::uuid, 'Restored from Arc')`;
      return 1;
    });
  }
  return { checked: events.length, fixed };
}

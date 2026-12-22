/** Background checks (docs/20). It sleeps until something is due, so an idle app leaves the database asleep. */
import { getSql } from '../../db/client.js';
import { formatUsd } from '../../shared/money.js';
import { rewardsEnabled } from './config.js';
import { checkX, syncActions } from './earn.js';
import { easeHolds, readWallet } from './holds.js';
import { nextSlot } from './maturity.js';
import { poolInfo, promised, sendOne } from './redeem.js';
import { settings } from './store.js';
import { xState } from './x-auth.js';

const LEASE_MS = 10 * 60_000, FAIL_MS = 5 * 60_000, MAX_SLEEP_MS = 24 * 3_600_000;

export type PoolHealth = { level: 'off' | 'unknown' | 'ok' | 'low' | 'urgent' | 'mismatch'; balanceUsd6?: string; promisedUsd6: string; freeUsd6?: string; daysLeft?: number | null; owedPointsUsd6: string; address?: string; signerGasUsd6?: string; signerOk?: boolean; paused?: boolean };
export async function poolHealth(fresh = false): Promise<PoolHealth> {
  const sql = getSql();
  const [r] = await sql<{ week: string; booked: string; points: string; warn: string }[]>`
    SELECT (SELECT COALESCE(sum(usd6), 0) FROM reward_redemptions WHERE state <> 'rejected' AND created_at > now() - interval '7 days')::text AS week,
      (SELECT COALESCE(sum(usd6), 0) FROM reward_redemptions WHERE state IN ('claimed', 'sending'))::text AS booked,
      (SELECT COALESCE(sum(points), 0) FROM reward_ledger)::text AS points, (SELECT pool_warn_usd6 FROM reward_settings)::text AS warn`;
  const owed = await promised();
  const base = { promisedUsd6: owed.toString(), owedPointsUsd6: (BigInt(r!.points) * 1000n).toString() };
  let p;
  try { p = await poolInfo(fresh); } catch { return { ...base, level: 'unknown' }; }
  if (!p) return { ...base, level: 'off' };
  const free = p.balance - owed;
  const perDay = BigInt(r!.week) / 7n;
  const daysLeft = perDay > 0n ? Number((free > 0n ? free : 0n) / perDay) : null;
  const level = p.totalPaid > BigInt(r!.booked) ? 'mismatch' : free < 0n || (daysLeft !== null && daysLeft < 3) ? 'urgent' : free < BigInt(r!.warn) || (daysLeft !== null && daysLeft < 14) ? 'low' : 'ok';
  return { ...base, level, balanceUsd6: p.balance.toString(), freeUsd6: free.toString(), daysLeft, address: p.address, signerGasUsd6: p.signerGas.toString(), signerOk: p.signerOk, paused: p.paused };
}

async function alertOnce(key: string, text: string) {
  const day = new Date().toISOString().slice(0, 10);
  const first = await getSql()`UPDATE reward_settings SET alerts = alerts || jsonb_build_object(${key}::text, ${day}::text) WHERE id = 1 AND alerts->>${key} IS DISTINCT FROM ${day} RETURNING id`;
  const hook = process.env.ALERT_WEBHOOK_URL;
  if (!first.length || !hook) return;
  await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, content: text }), signal: AbortSignal.timeout(10_000) }).catch(() => console.error('alert webhook failed'));
}

async function watchPool() {
  const h = await poolHealth(true);
  if (h.level === 'mismatch') {
    await getSql()`UPDATE reward_settings SET redeem_open = false WHERE id = 1`;
    await alertOnce('mismatch', 'Ownback rewards: the pool has paid more than our records show. Redeeming is closed. Open Admin → Rewards and run Reconcile.');
  } else if (h.level === 'urgent' || h.level === 'low') {
    await alertOnce(h.level, `Ownback rewards: pool ${h.level === 'urgent' ? 'needs money now' : 'is running low'}. ${formatUsd(BigInt(h.freeUsd6!) > 0n ? BigInt(h.freeUsd6!) : 0n)} free${h.daysLeft != null ? `, about ${h.daysLeft} days at this pace` : ''}.`);
  }
  if (h.signerGasUsd6 && BigInt(h.signerGasUsd6) < 100_000n && h.signerOk) await alertOnce('gas', 'Ownback rewards: the payout key has under $0.10 of USDC left for gas.');
}

/** Everything that is due now. Returns when to look again, or null when another process is on it. */
export async function runRewards(now = new Date()): Promise<Date | null> {
  const sql = getSql();
  const lease = await sql`UPDATE reward_settings SET lease_until = ${new Date(Date.now() + LEASE_MS)} WHERE id = 1 AND (lease_until IS NULL OR lease_until < now()) RETURNING id`;
  if (!lease.length) return null;
  try {
    const s = await settings();
    await easeHolds();
    // The invited friend deleted their account, so their clock is gone: give the spot back.
    await sql`UPDATE reward_claims r SET state = 'rejected', reason = 'not_reached', decided_at = now() FROM reward_campaigns c WHERE c.id = r.campaign_id AND r.state = 'pending' AND c.kind IN ('hold', 'buy_keep', 'referral') AND NOT EXISTS (SELECT 1 FROM reward_holds h WHERE h.claim_id = r.id)`;
    await syncActions();
    await checkX(now);
    if ((await xState()).broken) await alertOnce('x', 'Ownback rewards: our X sign-in ended, so X tasks wait for review. Open Admin → Rewards and connect X again.');
    const lowest = s.tiers.length ? s.tiers.map((t) => BigInt(t.minUsd6)).reduce((a, b) => (a < b ? a : b)) : null;
    const wallets = await sql<{ id: string }[]>`
      SELECT DISTINCT subject_id AS id FROM reward_holds WHERE state IN ('waiting', 'active', 'below') AND next_check_at <= ${now}
      UNION SELECT user_id FROM reward_users WHERE ${lowest !== null} AND last_value_usd6 >= ${(lowest ?? 0n).toString()}::bigint AND last_read_at < ${now}::timestamptz - interval '20 hours'`;
    // shortcut: one wallet read each, three at a time; past ~2,000 holders switch to multicall and getMultipleAccounts.
    const ids = wallets.map((w) => w.id);
    await Promise.all([0, 1, 2].map(async () => { for (let id = ids.pop(); id; id = ids.pop()) await readWallet(id, s, now).catch((e: Error) => console.error('rewards wallet failed', e.message?.slice(0, 160))); }));
    for (const r of await sql<{ id: string }[]>`SELECT id FROM reward_redemptions WHERE state = 'sending' ORDER BY sent_at LIMIT 50`) await sendOne(r.id).catch(() => {});
    await watchPool();
    await sql`DELETE FROM reward_readings WHERE at < now() - interval '400 days'`;
    const [next] = await sql<{ at: Date | null }[]>`
      SELECT LEAST((SELECT min(r.next_check_at) FROM reward_claims r JOIN reward_users u ON u.user_id = r.user_id AND NOT u.blocked WHERE r.state = 'pending'), (SELECT min(next_check_at) FROM reward_holds WHERE state IN ('waiting', 'active', 'below')),
        (SELECT now() + interval '5 minutes' FROM reward_redemptions WHERE state = 'sending' LIMIT 1)) AS at`;
    const slot = nextSlot(now, s.checks_per_day);
    return next?.at && next.at < slot ? next.at : slot;
  } finally {
    await sql`UPDATE reward_settings SET lease_until = NULL WHERE id = 1`.catch(() => {});
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
let wakeAt = Infinity;
let running = false;
function sleepUntil(at: number) {
  clearTimeout(timer);
  wakeAt = at;
  timer = setTimeout(tick, Math.min(MAX_SLEEP_MS, Math.max(1_000, at - Date.now())));
  timer.unref?.();
}
async function tick() {
  running = true; wakeAt = Infinity;
  let at = Date.now() + FAIL_MS;
  try { at = Math.max((await runRewards())?.getTime() ?? at, Date.now() + 60_000); } catch (e) { console.error('rewards run failed, trying again in 5 min', (e as Error).message?.slice(0, 160)); }
  running = false;
  sleepUntil(Math.min(at, wakeAt));
}
/** Something new is due sooner than planned (an X claim, a hold, a payment). */
export function nudgeRewards(at: Date) {
  if (running) wakeAt = Math.min(wakeAt, at.getTime());
  else if (timer && at.getTime() < wakeAt) sleepUntil(at.getTime());
}
/** On start it runs at once, which picks up whatever came due while we were down. */
export function startRewardsWorker() {
  if (rewardsEnabled()) sleepUntil(Date.now() + 5_000);
}

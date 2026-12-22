/** Reads wallets and moves the maturity clocks (docs/20 § Maturity). One reading serves every hold on that wallet. */
import { getSql } from '../../db/client.js';
import { portfolio } from '../portfolio.js';
import { nextSlot, stepHold } from './maturity.js';
import { approve, fileClaim, notice, reject, settings, type Settings } from './store.js';
import type { RewardHoldState } from '../../shared/states.js';

export type Reading = {
  /** Net portfolio value, or null when a balance couldn't be read. */
  value: bigint | null;
  /** A price was missing, so the real value is at least this. */
  atLeast: boolean;
  /** Token units held (free and locked), by asset. */
  held: Map<string, bigint>;
};
type Wallet = { id: string; evmAddress: string | null; solAddress: string | null };

async function readChain(u: Wallet): Promise<Reading> {
  const p = await portfolio(u, { fresh: true });
  const held = new Map(p.held.map((h) => [h.assetId, h.raw + h.lockedRaw]));
  if (!p.complete) return { value: null, atLeast: false, held };
  const net = p.dollars + p.owned + p.sol.valueUsd6 - p.owedUsd6;
  return { value: net > 0n ? net : 0n, atLeast: p.held.some((h) => h.priceUsd6 === 0n) || (p.sol.lamports > 0n && p.sol.priceUsd6 === 0n), held };
}
let reader = readChain;
/** Test seam. */
export function setReader(r: ((u: Wallet) => Promise<Reading>) | null) { reader = r ?? readChain; }

type Row = {
  id: string; claim_id: string; user_id: string; subject_id: string; asset_id: string | null; min_raw: string; need_seconds: string; ok_seconds: string; state: RewardHoldState;
  last_ok_at: Date | null; low_since: Date | null; kind: string; title: string; blocked: boolean; created_at: Date;
};
const WAIT_DAYS = 30; // someone who never reaches the minimum gives the spot back

/** Takes one reading of this wallet and applies it to all of its running holds. Returns true when something changed for the user. */
export async function readWallet(userId: string, s?: Settings, now = new Date()): Promise<boolean> {
  const sql = getSql();
  const [u] = await sql<{ id: string; evm: string | null; sol: string | null }[]>`SELECT id, evm_address AS evm, sol_address AS sol FROM users WHERE id = ${userId}::uuid`;
  if (!u) return false;
  const r = await reader({ id: u.id, evmAddress: u.evm, solAddress: u.sol }).catch((e: Error): Reading => { console.error('rewards reading failed', e.message?.slice(0, 160)); return { value: null, atLeast: false, held: new Map() }; });
  const cfg = s ?? (await settings());
  const slot = nextSlot(now, cfg.checks_per_day);
  return sql.begin(async (tx) => {
    if (r.value !== null && !r.atLeast) {
      await tx`INSERT INTO reward_readings (user_id, at, value_usd6) VALUES (${userId}::uuid, ${now}, ${r.value.toString()}::bigint) ON CONFLICT DO NOTHING`;
      await tx`UPDATE reward_users SET last_value_usd6 = ${r.value.toString()}::bigint, last_read_at = ${now} WHERE user_id = ${userId}::uuid`;
    }
    const holds = await tx<Row[]>`
      SELECT h.*, r.user_id, k.kind, k.title, COALESCE(u.blocked, false) AS blocked FROM reward_holds h
      JOIN reward_claims r ON r.id = h.claim_id JOIN reward_campaigns k ON k.id = r.campaign_id LEFT JOIN reward_users u ON u.user_id = r.user_id
      WHERE h.subject_id = ${userId}::uuid AND h.state IN ('waiting', 'active', 'below') ORDER BY h.created_at, h.id FOR UPDATE OF h`;
    const claimed = new Map<string, bigint>(); // the same shares can't back two buys: oldest first
    let changed = false;
    for (const h of holds) {
      const min = BigInt(h.min_raw);
      let have: bigint | null, ok: boolean | null;
      if (h.asset_id) {
        const before = claimed.get(h.asset_id) ?? 0n;
        have = r.value === null ? null : (r.held.get(h.asset_id) ?? 0n) - before;
        if (have !== null && have < 0n) have = 0n;
        ok = have === null ? null : have >= min;
        claimed.set(h.asset_id, before + min);
      } else {
        have = r.value;
        ok = have === null ? null : have >= min ? true : r.atLeast ? null : false;
      }
      let next = stepHold(
        { state: h.state, okSeconds: Number(h.ok_seconds), needSeconds: Number(h.need_seconds), lastOkAt: h.last_ok_at, lowSince: h.low_since }, ok, now,
        { graceMs: cfg.grace_hours * 3_600_000, onFail: h.asset_id ? 'fail' : 'restart', nextSlot: slot },
      );
      // The invited friend must also have added a real receipt; a blocked account waits for an admin.
      if (next.state === 'matured' && (h.blocked || (h.kind === 'referral' && !(await tx`SELECT 1 FROM purchases WHERE user_id = ${h.subject_id}::uuid AND status = 'saved' AND source <> 'typed' LIMIT 1`).length))) {
        next = { ...next, state: 'active', nextCheckAt: slot };
      }
      const expired = next.state === 'waiting' && now.getTime() - h.created_at.getTime() > WAIT_DAYS * 86_400_000;
      if (expired || next.state === 'failed') { await reject(tx, h.claim_id, expired ? 'not_reached' : 'sold_early', h.kind !== 'referral'); changed = true; continue; }
      await tx`
        UPDATE reward_holds SET state = ${next.state}, ok_seconds = ${next.okSeconds}, last_ok_at = ${next.lastOkAt}, low_since = ${next.lowSince}, next_check_at = ${next.nextCheckAt},
          value_raw = COALESCE(${have === null ? null : have.toString()}::numeric, value_raw), checked_at = CASE WHEN ${ok !== null} THEN ${now}::timestamptz ELSE checked_at END WHERE id = ${h.id}::uuid`;
      if (next.state === 'matured') await approve(tx, h.claim_id, { days: Number(h.need_seconds) / 86_400 });
      if (next.notify && h.user_id === h.subject_id) {
        const add = !h.asset_id && have !== null ? min - have : 0n;
        await notice(tx, h.user_id, next.notify === 'low' ? 'reward_hold_low' : 'reward_hold_reset', { title: h.title, ...(add > 0n ? { addUsd6: add.toString() } : {}), graceHours: cfg.grace_hours, sold: !!h.asset_id });
      }
      if (next.state !== h.state) changed = true;
    }
    return changed;
  });
}

/**
 * An edit that makes a goal easier (less money, fewer days) also reaches people already on it. A harder one never does:
 * they keep what they were promised (docs/20 § Editing a goal). Returns how many clocks changed; they're read again at once.
 */
export async function easeHolds(campaignId?: string): Promise<number> {
  const sql = getSql();
  const r = await sql`
    UPDATE reward_holds h SET min_raw = CASE WHEN h.asset_id IS NULL THEN LEAST(h.min_raw, g.min) ELSE h.min_raw END, need_seconds = LEAST(h.need_seconds, g.need), next_check_at = now()
    FROM reward_claims r JOIN (SELECT id, (params->>'minUsd6')::numeric AS min, (params->>'days')::bigint * 86400 AS need FROM reward_campaigns WHERE kind IN ('hold', 'buy_keep', 'referral')) g ON g.id = r.campaign_id
    WHERE r.id = h.claim_id AND h.state IN ('waiting', 'active', 'below') AND ${campaignId ? sql`g.id = ${campaignId}::uuid` : sql`true`} AND ((h.asset_id IS NULL AND h.min_raw > g.min) OR h.need_seconds > g.need)`;
  return r.count;
}

/** Files the claim and its clock together. */
export async function startHold(o: { campaignId: string; userId: string; subjectId: string; ref: string; assetId?: string; minRaw: bigint; days: number; since?: Date; evidence?: Record<string, unknown> }): Promise<{ claimId: string; fresh: boolean }> {
  return getSql().begin(async (tx) => {
    const { claim, fresh } = await fileClaim(tx, o.campaignId, o.userId, { ref: o.ref, state: 'pending', occurredAt: o.since, evidence: o.evidence });
    if (fresh) {
      await tx`
        INSERT INTO reward_holds (id, claim_id, subject_id, asset_id, min_raw, need_seconds, state, last_ok_at, next_check_at)
        VALUES (${claim.id}::uuid, ${claim.id}::uuid, ${o.subjectId}::uuid, ${o.assetId ?? null}, ${o.minRaw.toString()}::numeric, ${o.days * 86_400}, ${o.since ? 'active' : 'waiting'}, ${o.since ?? null}, now())`;
    }
    return { claimId: claim.id, fresh };
  });
}

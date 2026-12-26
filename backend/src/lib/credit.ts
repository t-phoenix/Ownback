/**
 * AI credit (D53): people pay once, in USDC, and each AI job is charged what it really cost.
 * A job sets its maximum aside first, so it can never cost more than was paid for. The table checks enforce it too.
 */
import { createHmac } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { getSql } from '../db/client.js';
import { USDC } from '../shared/chains.js';
import { ApiError } from '../shared/errors.js';
import { envFlag } from './env.js';
import { newId } from './ids.js';
import { arcSentUsd6 } from './wallet-send.js';

const num = (name: string, fallback: bigint) => (/^\d{1,12}$/.test(process.env[name] ?? '') ? BigInt(process.env[name]!) : fallback);
export const feeBps = () => { const n = num('AI_FEE_BPS', 1_000n); return n <= 5_000n ? n : 1_000n; };
export const MIN_TOPUP = 100_000n, MAX_TOPUP = 100_000_000n;

/** The wallet Ownback already owns. Refused when it is one the server spends from, or a contract we know. */
export function treasury(): `0x${string}` | null {
  const t = process.env.OWNBACK_TREASURY_EVM ?? '';
  const mine = ['KEEPER_ADDRESS', 'VAULT_ADDRESS', 'VAULT_OWNER', 'REWARDS_POOL_ADDRESS'].map((k) => process.env[k]?.toLowerCase());
  if (!envFlag('AI_CREDIT_ENABLED') || !/^0x[0-9a-fA-F]{40}$/.test(t) || /^0x0{40}$/.test(t) || t.toLowerCase() === USDC.arc.value.toLowerCase() || mine.includes(t.toLowerCase())) return null;
  return t as `0x${string}`;
}

type Tx = TransactionSql;
type Kind = 'grant' | 'topup' | 'fee' | 'charge' | 'refund';
/** One ledger row and the balance, together. false: this exact row was already booked. */
async function book(tx: Tx, userId: string, kind: Kind, usd6: bigint, ref: string, release = 0n): Promise<boolean> {
  const added = await tx`INSERT INTO ai_ledger (id, user_id, kind, usd6, ref) VALUES (${newId()}::uuid, ${userId}::uuid, ${kind}, ${usd6.toString()}::bigint, ${ref}) ON CONFLICT (kind, ref) DO NOTHING RETURNING id`;
  if (added.length) {
    await tx`INSERT INTO ai_accounts (user_id) VALUES (${userId}::uuid) ON CONFLICT DO NOTHING`;
    await tx`UPDATE ai_accounts SET balance_usd6 = balance_usd6 + ${usd6.toString()}::bigint, reserved_usd6 = reserved_usd6 - ${release.toString()}::bigint WHERE user_id = ${userId}::uuid`;
  }
  return added.length > 0;
}

/** What Ownback itself paid for AI today: free credit, failed reads, and anything above a job's maximum. */
async function houseLeft(): Promise<boolean> {
  const [r] = await getSql()<{ n: string }[]>`
    SELECT ((SELECT COALESCE(SUM(cost_usd6), 0) FROM ai_runs WHERE job_id IS NOT NULL AND created_at > now() - interval '1 day')
          + (SELECT COALESCE(SUM(usd6), 0) FROM ai_ledger WHERE kind IN ('charge', 'grant') AND created_at > now() - interval '1 day'))::text AS n`;
  return BigInt(r!.n) < num('AI_HOUSE_DAILY_USD6', 5_000_000n);
}

/** Once per Google account, ever. Only a keyed hash of the account is kept. */
export async function grantOnce(userId: string, googleSub: string): Promise<void> {
  const usd6 = num('AI_FREE_GRANT_USD6', 50_000n);
  if (usd6 <= 0n || !(await houseLeft())) return;
  const hash = createHmac('sha256', process.env.TOKEN_ENC_KEY!).update(`grant:${googleSub}`).digest('hex');
  await getSql().begin(async (tx) => {
    const first = await tx`INSERT INTO ai_grants (google_hash, usd6) VALUES (${hash}, ${usd6.toString()}::bigint) ON CONFLICT DO NOTHING RETURNING 1`;
    if (first.length) await book(tx, userId, 'grant', usd6, hash);
  });
}

export async function credit(userId: string) {
  const [a] = await getSql()<{ b: string; r: string }[]>`SELECT balance_usd6::text AS b, reserved_usd6::text AS r FROM ai_accounts WHERE user_id = ${userId}::uuid`;
  const balance = BigInt(a?.b ?? 0), reserved = BigInt(a?.r ?? 0);
  return { balance, reserved, available: balance - reserved };
}
/** What to pay so that `short` is left after the fee: rounded up to a cent, at least the smallest payment. */
export function topupFor(short: bigint): bigint {
  if (short <= 0n) return 0n;
  const gross = (short * 10_000n + (10_000n - feeBps()) - 1n) / (10_000n - feeBps());
  const cent = ((gross + 9_999n) / 10_000n) * 10_000n;
  return cent < MIN_TOPUP ? MIN_TOPUP : cent;
}

/** Credits a payment the chain confirms: USDC on Arc, from this user's own wallet, to the treasury. Safe to send again. */
export async function confirmTopup(userId: string, wallet: string, txHash: string, sent = arcSentUsd6): Promise<void> {
  const to = treasury();
  if (!to) throw new ApiError('FEATURE_OFF');
  const hash = txHash.toLowerCase();
  const usd6 = await sent(hash, wallet, to);
  if (usd6 <= 0n) throw new ApiError('VALIDATION', { reason: 'not_a_payment' });
  const fee = (usd6 * feeBps()) / 10_000n;
  await getSql().begin(async (tx) => {
    const added = await tx`INSERT INTO ai_payments (tx_hash, user_id, usd6, fee_usd6) VALUES (${hash}, ${userId}::uuid, ${usd6.toString()}::bigint, ${fee.toString()}::bigint) ON CONFLICT DO NOTHING RETURNING 1`;
    if (!added.length) return; // already counted
    await book(tx, userId, 'topup', usd6, hash);
    if (fee > 0n) await book(tx, userId, 'fee', -fee, hash);
  });
}

export type JobKind = 'read' | 'match' | 'explain';
/** Most one item may cost the user, and what it usually costs (docs/22 § Money rules). Anything above the maximum is ours to pay. */
export const PRICE: Record<JobKind, { max: bigint; est: bigint }> = { read: { max: 3_000n, est: 500n }, match: { max: 60_000n, est: 24_400n }, explain: { max: 5_000n, est: 900n } };

/** How many paid units one invoice is: finding who is behind it costs the same for one product or ten. */
export const unitsFor = (kind: JobKind, products: number) => (kind === 'match' ? Math.max(1, Math.ceil(Math.min(products, 30) / 10)) : 1);

/** Sets the maximum aside and starts, or doesn't start at all. */
export async function startJob(userId: string, kind: JobKind, o: { ids?: string[]; /** Paid units in total; one per item unless given. */ units?: number; from?: string; to?: string; agreedMax: bigint }): Promise<string> {
  const total = kind === 'explain' ? 1 : (o.ids?.length ?? 0), max = PRICE[kind].max * BigInt(o.units ?? total);
  if (!total) throw new ApiError('VALIDATION', { reason: 'nothing_to_read' });
  if (max > o.agreedMax) throw new ApiError('QUOTE_EXPIRED');
  if (!(await houseLeft())) throw new ApiError('RATE_LIMITED', { reason: 'house_limit' });
  const id = newId();
  await getSql().begin(async (tx) => {
    const [a] = await tx<{ free: string }[]>`SELECT (balance_usd6 - reserved_usd6)::text AS free FROM ai_accounts WHERE user_id = ${userId}::uuid FOR UPDATE`;
    const free = BigInt(a?.free ?? 0);
    if (free < max) throw new ApiError('AI_CREDIT_LOW', { shortUsd6: (max - free).toString(), payUsd6: topupFor(max - free).toString() });
    const made = await tx`INSERT INTO ai_jobs (id, user_id, kind, message_ids, from_on, to_on, max_usd6, total)
      VALUES (${id}::uuid, ${userId}::uuid, ${kind}, ${o.ids ?? []}, ${o.from ?? null}, ${o.to ?? null}, ${max.toString()}::bigint, ${total}) ON CONFLICT DO NOTHING RETURNING 1`;
    if (!made.length) throw new ApiError('JOB_RUNNING');
    await tx`UPDATE ai_accounts SET reserved_usd6 = reserved_usd6 + ${max.toString()}::bigint WHERE user_id = ${userId}::uuid`;
    if (kind === 'read') await tx`UPDATE gmail_messages SET read_state = 'queued' WHERE user_id = ${userId}::uuid AND message_id = ANY(${o.ids!})`;
  });
  return id;
}

/** One finished item: `save` writes its result in the same transaction as the charge. false: the job was stopped meanwhile, so nothing is saved or charged. */
export async function settleItem(jobId: string, item: string, cost: bigint, ok: boolean, save: (tx: Tx) => Promise<void>, units = 1): Promise<boolean> {
  return getSql().begin(async (tx) => {
    const [j] = await tx<{ user_id: string; kind: JobKind; status: string; left: string }[]>`SELECT user_id, kind, status, (max_usd6 - spent_usd6)::text AS left FROM ai_jobs WHERE id = ${jobId}::uuid FOR UPDATE`;
    if (j?.status !== 'running') return false;
    await save(tx);
    const max = PRICE[j.kind].max * BigInt(units), cap = max < BigInt(j.left) ? max : BigInt(j.left), charge = !ok ? 0n : cost < cap ? cost : cap;
    if (charge > 0n && (await book(tx, j.user_id, 'charge', -charge, `${jobId}:${item}`, charge))) {
      await tx`UPDATE ai_jobs SET spent_usd6 = spent_usd6 + ${charge.toString()}::bigint WHERE id = ${jobId}::uuid`;
    }
    await tx`UPDATE ai_jobs SET done = done + 1, failed = failed + ${ok ? 0 : 1}, lease_until = now() + interval '4 minutes' WHERE id = ${jobId}::uuid`;
    return true;
  });
}

/** Ends a job once and gives back everything it didn't use. */
export async function endJob(jobId: string, status: 'done' | 'stopped' | 'failed'): Promise<void> {
  await getSql().begin(async (tx) => {
    const [j] = await tx<{ user_id: string; left: string; message_ids: string[] }[]>`UPDATE ai_jobs SET status = ${status}, finished_at = now(), lease_until = NULL WHERE id = ${jobId}::uuid AND status = 'running' RETURNING user_id, (max_usd6 - spent_usd6)::text AS left, message_ids`;
    if (!j) return;
    await tx`UPDATE ai_accounts SET reserved_usd6 = reserved_usd6 - ${j.left}::bigint WHERE user_id = ${j.user_id}::uuid`;
    await tx`UPDATE gmail_messages SET read_state = 'found' WHERE user_id = ${j.user_id}::uuid AND read_state = 'queued' AND message_id = ANY(${j.message_ids})`;
  });
}

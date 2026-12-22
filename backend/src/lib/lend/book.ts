/**
 * The loan book (docs/04 § 8c): write down what a confirmed step really moved, finish steps whose answer we missed,
 * and list everything a user did with loans.
 */
import { getSql } from '../../db/client.js';
import { EXPLORER, USDC } from '../../shared/chains.js';
import { iconField, verifiedMint } from '../../shared/assets.js';
import { toUsd6 } from '../../shared/money.js';
import { assetDisplayName } from '../asset-name.js';
import { logEvent } from '../buy-pipeline.js';
import { rawToQty } from '../jupiter-price.js';
import { solRpc, tokenDeltaInTx } from '../jupiter-swap.js';
import { counted, loanIdFor } from './loans.js';
import { VENUE_LABEL, type LendStep, type Venue } from './venues.js';

export const LOAN_KINDS = ['open', 'borrow', 'repay', 'add', 'withdraw', 'close'] as const;
export type LoanKind = (typeof LOAN_KINDS)[number];
const EVENT: Record<LoanKind, string> = {
  open: 'loan_opened', borrow: 'loan_borrowed', repay: 'loan_repaid', add: 'loan_collateral_added', withdraw: 'loan_collateral_withdrawn', close: 'loan_closed',
};

export type PlanStep = LendStep & {
  /** The stock this step moves. */
  assetId?: string;
  needsUsdc?: boolean; needsMint?: string; setup?: boolean; setupRent?: string; maxFeeUsd6?: string;
};
/** loan_ops.steps: the plan, plus what happened. `sig` is stored before sending, so a lost answer can be looked up. */
export type StoredStep = Omit<PlanStep, 'colRaw' | 'debtUsd6'> & { colRaw: string; debtUsd6: string; ref?: string; sig?: string; sentAt?: string; gotRaw?: string };
export const stepJson = (s: PlanStep): StoredStep => ({ ...s, colRaw: s.colRaw.toString(), debtUsd6: s.debtUsd6.toString() });
export const stepOf = (j: StoredStep) => ({ ...j, colRaw: BigInt(j.colRaw), debtUsd6: BigInt(j.debtUsd6) });

export type OpRow = {
  id: string; loan_id: string | null; venue: Venue; kind: LoanKind; asset_id: string | null; steps: StoredStep[]; step: number;
  status: string; msg_hash: string | null; col_raw: string; debt_usd6: bigint; fee_usd6: bigint;
};
export const opCols = () => getSql()`id, loan_id, venue, kind, asset_id, steps, step, status, msg_hash, col_raw, debt_usd6, fee_usd6`;
type User = { id: string; solAddress?: string | null };

export const logLoan = (userId: string, kind: LoanKind, loanId: string, steps: { assetId?: string }[], assetId: string | null, usd6: bigint, tx?: string) => {
  const ids = [...new Set(steps.flatMap((s) => (s.assetId ? [s.assetId] : [])))];
  return logEvent(userId, EVENT[kind], { assetId: assetId ?? ids[0] ?? null, ...(ids.length > 1 ? { more: ids.length - 1 } : {}), usd6: usd6.toString(), ...(tx ? { tx } : {}) }, `/loans/${loanId}`);
};

/**
 * Book the step that just confirmed, with amounts read from the tx. Moves the op to its next step, or finishes it.
 * null = another request booked it first.
 */
export async function bookStep(user: User, o: OpRow, sig: string): Promise<{ loanId: string; last: boolean; usdcDelta: bigint } | null> {
  const sql = getSql();
  const s = o.steps[o.step]!;
  const assetId = s.assetId ?? o.asset_id;
  const mint = assetId ? verifiedMint(assetId, 'solana') : undefined;
  const usdcDelta = await tokenDeltaInTx(sig, user.solAddress!, USDC.solana.value);
  const stepFee = o.step === 0 ? BigInt(o.fee_usd6) : 0n;
  const debtDelta = BigInt(s.debtUsd6) > 0n ? BigInt(s.debtUsd6) : usdcDelta < 0n && (s.debtAll || BigInt(s.debtUsd6) < 0n) ? usdcDelta + stepFee : 0n;
  const got = mint && (BigInt(s.colRaw) !== 0n || s.colAll) ? -(await tokenDeltaInTx(sig, user.solAddress!, mint.mint)) : 0n;
  const colRaw = BigInt(o.col_raw) + (assetId === o.asset_id ? got : 0n);
  const debt = BigInt(o.debt_usd6) + debtDelta;
  const loanId = o.loan_id ?? (await loanIdFor(user.id, o.venue, o.venue === 'kamino' ? 'xstocks' : s.ref ?? `${s.marketRef}:?`));
  const steps = o.steps.map((x, i) => (i === o.step ? { ...x, sig, gotRaw: got.toString() } : x));
  const last = o.step + 1 >= o.steps.length;
  const done = await sql`UPDATE loan_ops SET status = ${last ? 'done' : 'signing'}, step = ${last ? o.step : o.step + 1}, msg_hash = NULL, loan_id = ${loanId}::uuid, steps = ${sql.json(steps as never)},
    col_raw = ${colRaw.toString()}, debt_usd6 = ${debt.toString()}::bigint, tx_sig = ${sig}, finished_at = now()
    WHERE id = ${o.id}::uuid AND status = 'sent' AND step = ${o.step} RETURNING id`;
  if (!done.length) return null;
  if (last) {
    if (o.kind === 'close') await sql`UPDATE loans SET closed_at = now() WHERE id = ${loanId}::uuid`;
    await logLoan(user.id, o.kind, loanId, steps, o.asset_id, debt, sig);
  }
  return { loanId, last, usdcDelta };
}

/** A blockhash lives about 90 seconds: a tx the chain still doesn't know after this never landed. */
const LOST_MS = 180_000;

/** Steps we sent but never heard back about: book them if they landed, fail them if they can't land any more. */
export async function settleSent(user: User): Promise<void> {
  if (!user.solAddress) return;
  const sql = getSql();
  const rows = await sql<OpRow[]>`SELECT ${opCols()} FROM loan_ops WHERE user_id = ${user.id}::uuid AND status = 'sent' ORDER BY created_at LIMIT 5`;
  for (const o of rows) {
    const s = o.steps[o.step];
    const age = Date.now() - Date.parse(s?.sentAt ?? '1970-01-01');
    if (age < 120_000) continue; // its own request is still waiting for it
    const fail = (why: string) => sql`UPDATE loan_ops SET status = 'failed', error = ${why} WHERE id = ${o.id}::uuid AND status = 'sent' AND step = ${o.step}`;
    if (!s?.sig) { await fail('not_sent'); continue; }
    const st = (await solRpc().getSignatureStatuses([s.sig], { searchTransactionHistory: true })).value[0];
    if (st?.err) await fail('TX_REVERTED');
    else if (st?.confirmationStatus === 'confirmed' || st?.confirmationStatus === 'finalized') {
      const b = await bookStep(user, o, s.sig);
      // Steps are left, but nobody is there to sign them: what is booked stands, the rest starts fresh from the loan page.
      if (b && !b.last) await sql`UPDATE loan_ops SET status = 'failed', error = 'stopped' WHERE id = ${o.id}::uuid AND status = 'signing'`;
    } else if (age > LOST_MS) await fail('TX_NOT_FOUND');
  }
}

type HistoryRow = { id: string; loan_id: string; venue: Venue; kind: LoanKind; status: string; asset_id: string | null; steps: StoredStep[]; col_raw: string; debt_usd6: bigint; fee_usd6: bigint; tx_sig: string | null; at: Date };

/** What happened, newest first: one loan's steps, or every loan's. `before` = the last id of the previous page. */
export async function loanHistory(userId: string, opts: { loanId?: string; before?: string; limit?: number } = {}) {
  const sql = getSql(), limit = opts.limit ?? 30;
  const rows = await sql<HistoryRow[]>`
    SELECT id, loan_id, venue, kind, status, asset_id, steps, col_raw, debt_usd6, fee_usd6, tx_sig, COALESCE(finished_at, created_at) AS at FROM loan_ops
    WHERE user_id = ${userId}::uuid AND loan_id IS NOT NULL AND ${counted()}
      ${opts.loanId ? sql`AND loan_id = ${opts.loanId}::uuid` : sql``}
      ${opts.before ? sql`AND (created_at, id) < (SELECT created_at, id FROM loan_ops WHERE id = ${opts.before}::uuid AND user_id = ${userId}::uuid)` : sql``}
    ORDER BY created_at DESC, id DESC LIMIT ${limit + 1}`;
  return { items: rows.slice(0, limit).map(historyJson), nextCursor: rows.length > limit ? rows[limit - 1]!.id : null };
}

function historyJson(o: HistoryRow) {
  const moved = new Map<string, bigint>();
  for (const s of Array.isArray(o.steps) ? o.steps : []) if (s.assetId && s.gotRaw) moved.set(s.assetId, (moved.get(s.assetId) ?? 0n) + BigInt(s.gotRaw));
  if (!moved.size && o.asset_id && o.col_raw !== '0') moved.set(o.asset_id, BigInt(o.col_raw));
  const assets = [...moved].flatMap(([assetId, raw]) => {
    const m = verifiedMint(assetId, 'solana');
    return m && raw !== 0n ? [{ assetId, name: assetDisplayName(assetId), ...iconField(assetId), token: m.symbol, qty: rawToQty(raw, m.decimals) }] : [];
  });
  return {
    id: o.id, loanId: o.loan_id, venue: o.venue, venueLabel: VENUE_LABEL[o.venue], kind: o.kind, at: o.at.toISOString(), assets,
    // Kept for the native app: the first stock.
    ...(assets[0] ? { token: assets[0].token, qty: assets[0].qty } : {}),
    debtUsd6: o.debt_usd6.toString(), feeUsd6: toUsd6(o.fee_usd6), ...(o.status === 'done' ? {} : { partial: true }),
    ...(o.tx_sig ? { explorerUrl: EXPLORER.solTx(o.tx_sig) } : {}),
  };
}

/** All-time borrowed and repaid, across open and closed loans. */
export async function loanLifetime(userId: string) {
  const [r] = await getSql()<{ borrowed: string; repaid: string; fees: string }[]>`
    SELECT COALESCE(SUM(debt_usd6) FILTER (WHERE debt_usd6 > 0), 0)::text AS borrowed, COALESCE(-SUM(debt_usd6) FILTER (WHERE debt_usd6 < 0), 0)::text AS repaid,
      COALESCE(SUM(fee_usd6) FILTER (WHERE debt_usd6 > 0), 0)::text AS fees
    FROM loan_ops WHERE user_id = ${userId}::uuid AND ${counted()}`;
  return { borrowedUsd6: toUsd6(BigInt(r?.borrowed ?? '0')), repaidUsd6: toUsd6(BigInt(r?.repaid ?? '0')), feesUsd6: toUsd6(BigInt(r?.fees ?? '0')) };
}

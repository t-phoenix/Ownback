/**
 * D49: a user's loans as the app shows them. Amounts are live from the lender (real mode) or from the
 * loan_ops book (MOCK_CHAIN); the DB adds the loan id and the borrowed − repaid principal.
 */
import { getSql } from '../../db/client.js';
import { ApiError } from '../../shared/errors.js';
import { toUsd6 } from '../../shared/money.js';
import { iconField, verifiedMint } from '../../shared/assets.js';
import { assetDisplayName } from '../asset-name.js';
import { mockChain } from '../env.js';
import { newId } from '../ids.js';
import { jupiterPricesUsd6, rawToQty } from '../jupiter-price.js';
import {
  LTV_BUFFER_BPS, blendBps, dropToLiqBps, healthBand, interestUsd6, liqPriceUsd6, ltvBps, roomUnder, valueOf, withdrawableRaw,
} from './math.js';
import { VENUE_LABEL, lendingEnabled, loanMarkets, readPositions, type LoanPosition, type Venue } from './venues.js';

type User = { id: string; solAddress?: string | null };

/** MOCK_CHAIN: positions from the book (no interest), priced like everything else in mock mode. */
async function bookPositions(userId: string): Promise<LoanPosition[]> {
  const sql = getSql();
  const rows = await sql<{ venue: Venue; venue_ref: string; asset_id: string | null; col: string; debt: string }[]>`
    SELECT l.venue, l.venue_ref, o.asset_id, COALESCE(SUM(o.col_raw::numeric), 0)::text AS col, COALESCE(SUM(o.debt_usd6), 0)::text AS debt
    FROM loans l JOIN loan_ops o ON o.loan_id = l.id AND o.status = 'done'
    WHERE l.user_id = ${userId}::uuid AND l.closed_at IS NULL
    GROUP BY l.venue, l.venue_ref, o.asset_id`;
  const markets = await loanMarkets().catch(() => []);
  const mints = [...new Set(rows.flatMap((r) => (r.asset_id ? [verifiedMint(r.asset_id, 'solana')?.mint ?? ''] : [])).filter(Boolean))];
  const prices = await jupiterPricesUsd6(mints, { display: true }).catch(() => new Map<string, bigint>());
  const byLoan = new Map<string, LoanPosition>();
  for (const r of rows) {
    const key = `${r.venue}|${r.venue_ref}`;
    const pos = byLoan.get(key) ?? { venue: r.venue, ref: r.venue_ref, collateral: [], collateralUsd6: 0n, debtUsd6: 0n, limitUsd6: 0n, maxLtvBps: 0, liqLtvBps: 0, rateBps: 0 };
    pos.debtUsd6 += BigInt(r.debt);
    const m = r.asset_id ? verifiedMint(r.asset_id, 'solana') : undefined;
    const raw = BigInt(r.col.split('.')[0] ?? '0');
    if (m && raw > 0n) {
      const v = valueOf(raw, m.decimals, prices.get(m.mint) ?? 0n);
      const mk = markets.find((x) => x.venue === r.venue && x.assetId === r.asset_id);
      pos.collateral.push({ assetId: r.asset_id!, mint: m.mint, decimals: m.decimals, raw, valueUsd6: v, maxLtvBps: mk?.maxLtvBps ?? 0, liqLtvBps: mk?.liqLtvBps ?? 0 });
      pos.collateralUsd6 += v;
      pos.limitUsd6 += (v * BigInt(mk?.maxLtvBps ?? 0)) / 10_000n;
      pos.maxLtvBps = blendBps(pos.collateral.map((c) => ({ valueUsd6: c.valueUsd6, bps: c.maxLtvBps })));
      pos.liqLtvBps = blendBps(pos.collateral.map((c) => ({ valueUsd6: c.valueUsd6, bps: c.liqLtvBps })));
      if (mk) pos.rateBps = mk.rateBps;
    }
    byLoan.set(key, pos);
  }
  return [...byLoan.values()].filter((p) => p.collateral.length || p.debtUsd6 > 0n);
}

/** What each op really did counts: finished ones, and the finished steps of one that stopped half way (docs/04 § 8c). */
export const counted = () => getSql()`(status = 'done' OR step > 0)`;

/**
 * Live positions (or the mock book), and any lender that didn't answer. Asks only lenders where the user has a loan with us
 * (cheap DB check first); `all` asks every lender, so a loan opened on the lender's own site shows up too.
 */
export async function positionsRead(user: User, opts: { all?: boolean } = {}): Promise<{ positions: LoanPosition[]; down: Venue[] }> {
  const none = { positions: [], down: [] };
  if (!lendingEnabled()) return none;
  const rows = await getSql()<{ venue: Venue }[]>`SELECT DISTINCT venue FROM loans WHERE user_id = ${user.id}::uuid AND closed_at IS NULL`;
  if (mockChain()) return rows.length ? { positions: await bookPositions(user.id), down: [] } : none;
  if (!user.solAddress || (!rows.length && !opts.all)) return none;
  return readPositions(user.solAddress, opts.all ? undefined : rows.map((r) => r.venue));
}

/** Every live position, or an error when a lender didn't answer: use this before acting on it. */
export async function positionsOf(user: User): Promise<LoanPosition[]> {
  const r = await positionsRead(user);
  if (r.down.length) throw new ApiError('UPSTREAM', { reason: 'lender_down', venues: r.down });
  return r.positions;
}

/** The DB row for a live position, created on first sight. */
export async function loanIdFor(userId: string, venue: Venue, ref: string): Promise<string> {
  const sql = getSql();
  const [r] = await sql<{ id: string }[]>`
    INSERT INTO loans (id, user_id, venue, venue_ref) VALUES (${newId()}::uuid, ${userId}::uuid, ${venue}, ${ref})
    ON CONFLICT (user_id, venue, venue_ref) DO UPDATE SET closed_at = NULL
    RETURNING id`;
  return r!.id;
}

export function loanJson(p: LoanPosition, id: string, principalUsd6: bigint, openedAt: Date | null) {
  const ltv = ltvBps(p.debtUsd6, p.collateralUsd6);
  const single = p.collateral.length === 1 ? p.collateral[0]! : null;
  // The lender's limit less our buffer on everything that backs the loan.
  const buffer = (p.collateralUsd6 * BigInt(LTV_BUFFER_BPS)) / 10_000n;
  const limit = p.limitUsd6 > buffer ? p.limitUsd6 - buffer : 0n;
  return {
    loanId: id,
    venue: p.venue,
    venueLabel: VENUE_LABEL[p.venue],
    ...(p.account ? { account: p.account, explorerUrl: `https://solscan.io/account/${p.account}` } : {}),
    collateral: p.collateral.map((c) => ({
      assetId: c.assetId, name: assetDisplayName(c.assetId), ...iconField(c.assetId),
      token: verifiedMint(c.assetId, 'solana')?.symbol ?? '', qty: rawToQty(c.raw, c.decimals), raw: c.raw.toString(), decimals: c.decimals,
      valueUsd6: toUsd6(c.valueUsd6),
      priceUsd6: toUsd6(c.raw > 0n ? (c.valueUsd6 * 10n ** BigInt(c.decimals)) / c.raw : 0n),
      maxLtvBps: c.maxLtvBps, liqLtvBps: c.liqLtvBps,
      // Most that can come back out while the whole loan stays inside its limit.
      withdrawableRaw: withdrawableRaw(c.raw, c.valueUsd6, c.maxLtvBps, limit, p.debtUsd6).toString(),
    })),
    collateralUsd6: toUsd6(p.collateralUsd6),
    owedUsd6: toUsd6(p.debtUsd6),
    principalUsd6: toUsd6(principalUsd6 > 0n ? principalUsd6 : 0n),
    interestUsd6: toUsd6(interestUsd6(p.debtUsd6, principalUsd6)),
    rateBps: p.rateBps,
    ltvBps: ltv,
    maxLtvBps: p.maxLtvBps,
    liqLtvBps: p.liqLtvBps,
    health: healthBand(ltv, p.liqLtvBps),
    dropToLiqBps: dropToLiqBps(ltv, p.liqLtvBps),
    borrowLimitUsd6: toUsd6(limit),
    borrowRoomUsd6: toUsd6(roomUnder(limit, p.debtUsd6)),
    ...(single ? { liqPriceUsd6: toUsd6(liqPriceUsd6(p.debtUsd6, single.raw, single.decimals, p.liqLtvBps)) } : {}),
    ...(openedAt ? { openedAt: openedAt.toISOString() } : {}),
  };
}
export type LoanJson = ReturnType<typeof loanJson>;

/**
 * Borrowed − repaid since the loan was last empty. Paying it all off settles its interest too, so the balance stops at 0:
 * otherwise interest already paid would show again on the next borrow (Kamino reuses one account).
 */
export function openBook(ops: { kind: string; debt: string; at: Date }[]): { principal: bigint; opened: Date | null } {
  let principal = 0n, opened: Date | null = null;
  for (const o of ops) {
    opened ??= o.at;
    principal += BigInt(o.debt);
    if (principal < 0n) principal = 0n;
    if (o.kind === 'close') { principal = 0n; opened = null; }
  }
  return { principal, opened };
}

/** Every open loan with ids and principal, worst health first. */
export async function userLoans(user: User, positions?: LoanPosition[]): Promise<LoanJson[]> {
  const list = positions ?? (await positionsOf(user));
  if (!list.length) return [];
  const sql = getSql();
  const out: LoanJson[] = [];
  for (const p of list) {
    const id = await loanIdFor(user.id, p.venue, p.ref);
    const { principal, opened } = openBook(await sql<{ kind: string; debt: string; at: Date }[]>`
      SELECT kind, debt_usd6::text AS debt, created_at AS at FROM loan_ops WHERE loan_id = ${id}::uuid AND ${counted()} ORDER BY created_at, id`);
    // A loan opened outside Ownback has no book: treat what is owed as principal (no interest shown).
    out.push(loanJson(p, id, opened ? principal : p.debtUsd6, opened));
  }
  const rank = { at_risk: 0, watch: 1, safe: 2 } as const;
  return out.sort((a, b) => rank[a.health] - rank[b.health] || b.ltvBps - a.ltvBps);
}

/** Raw collateral per asset locked in loans (holdings show it as owned, but not free to sell or send). */
export function lockedByAsset(positions: LoanPosition[]): Map<string, bigint> {
  const m = new Map<string, bigint>();
  for (const p of positions) for (const c of p.collateral) m.set(c.assetId, (m.get(c.assetId) ?? 0n) + c.raw);
  return m;
}

/**
 * D49: a user's loans as the app shows them. Amounts are live from the lender (real mode) or from the
 * loan_ops book (MOCK_CHAIN); the DB adds the loan id and the borrowed − repaid principal.
 */
import { getSql } from '../../db/client.js';
import { toUsd6 } from '../../shared/money.js';
import { iconField, verifiedMint } from '../../shared/assets.js';
import { assetDisplayName } from '../asset-name.js';
import { mockChain } from '../env.js';
import { newId } from '../ids.js';
import { jupiterPricesUsd6, rawToQty } from '../jupiter-price.js';
import {
  borrowRoomUsd6, dropToLiqBps, healthBand, interestUsd6, liqPriceUsd6, ltvBps, valueOf, withdrawableRaw,
} from './math.js';
import { VENUE_LABEL, lendingEnabled, loanMarkets, loanPositions, type LoanPosition, type Venue } from './venues.js';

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
    const pos = byLoan.get(key) ?? { venue: r.venue, ref: r.venue_ref, collateral: [], collateralUsd6: 0n, debtUsd6: 0n, maxLtvBps: 0, liqLtvBps: 0, rateBps: 0 };
    pos.debtUsd6 += BigInt(r.debt);
    const m = r.asset_id ? verifiedMint(r.asset_id, 'solana') : undefined;
    const raw = BigInt(r.col.split('.')[0] ?? '0');
    if (m && raw > 0n) {
      const v = valueOf(raw, m.decimals, prices.get(m.mint) ?? 0n);
      pos.collateral.push({ assetId: r.asset_id!, mint: m.mint, decimals: m.decimals, raw, valueUsd6: v });
      pos.collateralUsd6 += v;
      const mk = markets.find((x) => x.venue === r.venue && x.assetId === r.asset_id);
      if (mk) { pos.maxLtvBps = mk.maxLtvBps; pos.liqLtvBps = mk.liqLtvBps; pos.rateBps = mk.rateBps; }
    }
    byLoan.set(key, pos);
  }
  return [...byLoan.values()].filter((p) => p.collateral.length || p.debtUsd6 > 0n);
}

/** Live positions (or the mock book). Empty when loans are off or the user never had one (cheap DB check first). */
export async function positionsOf(user: User): Promise<LoanPosition[]> {
  if (!lendingEnabled()) return [];
  const [any] = await getSql()<{ n: number }[]>`SELECT count(*)::int AS n FROM loans WHERE user_id = ${user.id}::uuid AND closed_at IS NULL`;
  if (!any?.n) return [];
  if (mockChain()) return bookPositions(user.id);
  if (!user.solAddress) return [];
  return loanPositions(user.solAddress);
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
      // Most that can come back out while staying at max LTV (this stock priced on its own).
      withdrawableRaw: (single ? withdrawableRaw(c.raw, c.decimals, (c.valueUsd6 * 10n ** BigInt(c.decimals)) / (c.raw || 1n), p.debtUsd6, p.maxLtvBps) : (p.debtUsd6 > 0n ? 0n : c.raw)).toString(),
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
    borrowRoomUsd6: toUsd6(borrowRoomUsd6(p.collateralUsd6, p.debtUsd6, Math.max(0, p.maxLtvBps - 50))),
    ...(single ? { liqPriceUsd6: toUsd6(liqPriceUsd6(p.debtUsd6, single.raw, single.decimals, p.liqLtvBps)) } : {}),
    ...(openedAt ? { openedAt: openedAt.toISOString() } : {}),
  };
}
export type LoanJson = ReturnType<typeof loanJson>;

/** Every open loan with ids and principal, worst health first. */
export async function userLoans(user: User, positions?: LoanPosition[]): Promise<LoanJson[]> {
  const list = positions ?? (await positionsOf(user));
  if (!list.length) return [];
  const sql = getSql();
  const out: LoanJson[] = [];
  for (const p of list) {
    const id = await loanIdFor(user.id, p.venue, p.ref);
    const [b] = await sql<{ principal: string; opened: Date | null }[]>`
      SELECT COALESCE(SUM(debt_usd6), 0)::text AS principal, MIN(created_at) AS opened FROM loan_ops WHERE loan_id = ${id}::uuid AND status = 'done'`;
    // A loan opened outside Ownback has no book: treat what is owed as principal (no interest shown).
    const principal = b && b.opened ? BigInt(b.principal) : p.debtUsd6;
    out.push(loanJson(p, id, principal, b?.opened ?? null));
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

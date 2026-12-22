/**
 * D49: borrow USDC against xStocks (Jupiter Lend, Kamino). The user signs every step; the relay pays SOL.
 * Live loan amounts come from the lender; the server re-checks limits before it builds anything.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import { getSql } from '../db/client.js';
import { ApiError } from '../shared/errors.js';
import { toUsd6 } from '../shared/money.js';
import { EXPLORER, USDC } from '../shared/chains.js';
import { iconField, verifiedMint } from '../shared/assets.js';
import { assetDisplayName } from '../lib/asset-name.js';
import { mockChain } from '../lib/env.js';
import { jsonError, requireCsrf, requireUser } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { jupiterPriceUsd6, rawToQty } from '../lib/jupiter-price.js';
import { submitSigned, tokenBalanceRaw, txIdOf } from '../lib/jupiter-swap.js';
import { qtyToRaw } from '../lib/qty.js';
import { portfolio } from '../lib/portfolio.js';
import { heldRaw } from './sells.js';
import { limitPart, roomUnder, setupFeeUsd6, valueOf } from '../lib/lend/math.js';
import { LOAN_KINDS as KINDS, bookStep, logLoan, loanHistory, loanLifetime, opCols, settleSent, stepJson, stepOf, type LoanKind as Kind, type OpRow, type StoredStep } from '../lib/lend/book.js';
import { buildLendTx } from '../lib/lend/tx.js';
import { lockedByAsset, loanIdFor, positionsOf, positionsRead, userLoans, type LoanJson } from '../lib/lend/loans.js';
import {
  VENUES, VENUE_LABEL, hasKaminoObligation, lenderInstructions, lendingEnabled, loanMarkets, type LoanMarket, type Venue,
} from '../lib/lend/venues.js';

export const loanRoutes = new Hono();
const SOL_USDC = USDC.solana.value;
const WSOL = 'So11111111111111111111111111111111111111112';
/** Rent the lenders took in the 9 Dec mainnet simulation (Jupiter position, Kamino obligation + user LUT). Estimate only; the exact fee is measured per tx. */
const SETUP_RENT_LAMPORTS: Record<Venue, bigint> = { jupiter: 17_299_960n, kamino: 24_465_280n };
/** Kamino holds 8 stocks in one account; more than 5 at once would be 6 signatures in a row. */
const MAX_STOCKS = 8, MAX_AT_ONCE = 5;

type User = Awaited<ReturnType<typeof requireUser>>;

function requireLending() {
  if (!lendingEnabled()) throw new ApiError('FEATURE_OFF', { reason: 'loans_off' });
}

/** Stock the user can still move: wallet balance (real) or book − locked (mock). */
async function freeRaw(user: User, assetId: string): Promise<bigint> {
  const held = await heldRaw(user, assetId);
  if (!mockChain()) return held;
  const locked = lockedByAsset(await positionsOf(user)).get(assetId) ?? 0n;
  return held > locked ? held - locked : 0n;
}

async function usdcFree(user: User): Promise<bigint | null> {
  if (mockChain()) return null; // mock: no wallet USDC to check
  return user.solAddress ? tokenBalanceRaw(user.solAddress, SOL_USDC) : 0n;
}

async function setupFeeEstimate(venue: Venue): Promise<bigint> {
  const sol = await jupiterPriceUsd6(WSOL).catch(() => null);
  return sol ? setupFeeUsd6(SETUP_RENT_LAMPORTS[venue], sol) : 0n;
}

const parseUsd6 = (s: string | undefined, path: string) => {
  if (!s || !/^\d+$/.test(s) || BigInt(s) <= 0n) throw new ApiError('VALIDATION', { issues: [{ path: [path], message: 'invalid' }] });
  return BigInt(s);
};

const uuid = (v: string | undefined) => {
  if (!z.string().uuid().safeParse(v).success) throw new ApiError('NOT_FOUND');
  return v!;
};

// ---------- reads ----------

/** Lender terms for one stock, as the app shows them. */
function lendersFor(assetId: string, markets: LoanMarket[], loans: LoanJson[], fees: Record<string, bigint>, kaminoAcct: boolean) {
  const mine = markets.filter((m) => m.assetId === assetId);
  const best = mine.filter((m) => !m.paused).sort((a, b) => a.rateBps - b.rateBps)[0];
  return mine.map((m) => {
    const loan = loans.find((l) => l.venue === m.venue && (m.venue === 'kamino' || l.collateral.some((x) => x.assetId === assetId)));
    return {
      venue: m.venue, label: VENUE_LABEL[m.venue], maxLtvBps: m.maxLtvBps, liqLtvBps: m.liqLtvBps, rateBps: m.rateBps, priceUsd6: toUsd6(m.priceUsd6),
      minBorrowUsd6: toUsd6(m.minBorrowUsd6), availableUsd6: toUsd6(m.availableUsd6), paused: m.paused,
      recommended: best?.venue === m.venue,
      // Kamino keeps one account per wallet: the fee is only for the first loan there.
      setupFeeUsd6: toUsd6(m.venue === 'kamino' && (kaminoAcct || loan) ? 0n : fees[m.venue] ?? 0n),
      ...(loan ? { loanId: loan.loanId } : {}),
    };
  });
}

/** `?assetId`: lenders for one stock, the user's free amount and any loan already holding it. Without it: every stock a lender takes. */
loanRoutes.get('/loans/markets', async (c) => {
  try {
    requireLending();
    const user = await requireUser(c);
    const assetId = c.req.query('assetId');
    const mint = assetId ? verifiedMint(assetId, 'solana') : undefined;
    if (assetId && !mint) throw new ApiError('FEATURE_OFF');
    const [markets, loans, kaminoAcct, fees] = await Promise.all([
      loanMarkets(), positionsRead(user).then((r) => userLoans(user, r.positions)),
      !mockChain() && user.solAddress ? hasKaminoObligation(user.solAddress).catch(() => false) : Promise.resolve(false),
      Promise.all(VENUES.map(async (v) => [v, await setupFeeEstimate(v)] as const)).then(Object.fromEntries) as Promise<Record<string, bigint>>,
    ]);
    if (assetId && mint) {
      const [free, price] = await Promise.all([freeRaw(user, assetId), jupiterPriceUsd6(mint.mint)]);
      return c.json({
        assetId, name: assetDisplayName(assetId), ...iconField(assetId), token: mint.symbol, decimals: mint.decimals,
        freeRaw: free.toString(), freeQty: rawToQty(free, mint.decimals), priceUsd6: toUsd6(price ?? 0n),
        lenders: lendersFor(assetId, markets, loans, fees, kaminoAcct),
      });
    }
    const p = await portfolio(user);
    const assets = [...new Map(markets.map((m) => [m.assetId, m])).values()].map((m) => {
      const h = p.held.find((x) => x.assetId === m.assetId);
      const price = h?.priceUsd6 || m.priceUsd6, free = h?.raw ?? 0n;
      return {
        assetId: m.assetId, name: assetDisplayName(m.assetId), ...iconField(m.assetId), token: m.symbol, decimals: m.decimals,
        freeRaw: free.toString(), freeQty: rawToQty(free, m.decimals), freeValueUsd6: toUsd6(valueOf(free, m.decimals, price)), priceUsd6: toUsd6(price),
        lenders: lendersFor(m.assetId, markets, loans, fees, kaminoAcct),
      };
    });
    assets.sort((a, b) => Number(BigInt(b.freeValueUsd6) - BigInt(a.freeValueUsd6)) || Math.max(...b.lenders.map((l) => l.maxLtvBps)) - Math.max(...a.lenders.map((l) => l.maxLtvBps)) || a.name.localeCompare(b.name));
    return c.json({ assets, stale: p.stale });
  } catch (e) {
    return jsonError(c, e);
  }
});

/** `?all=1` (the Loans page) also asks lenders where the user has no loan with us, and finishes steps we lost track of. */
loanRoutes.get('/loans', async (c) => {
  try {
    if (!lendingEnabled()) return c.json({ enabled: false, loans: [], owedUsd6: '0' });
    const user = await requireUser(c);
    const all = c.req.query('all') === '1';
    if (all && !mockChain()) await settleSent(user).catch(() => {});
    const r = await positionsRead(user, { all });
    const loans = await userLoans(user, r.positions);
    const owed = loans.reduce((s, l) => s + BigInt(l.owedUsd6), 0n);
    return c.json({ enabled: true, loans, owedUsd6: toUsd6(owed), ...(r.down.length ? { down: r.down.map((v) => VENUE_LABEL[v]) } : {}) });
  } catch (e) {
    return jsonError(c, e);
  }
});

/** Everything the user ever did with loans, 20 at a time, open and closed. */
loanRoutes.get('/loans/history', async (c) => {
  try {
    requireLending();
    const user = await requireUser(c);
    const before = c.req.query('before');
    const [page, lifetime] = await Promise.all([loanHistory(user.id, { limit: 20, ...(before ? { before: uuid(before) } : {}) }), before ? null : loanLifetime(user.id)]);
    return c.json({ ...page, ...(lifetime ? { lifetime } : {}) });
  } catch (e) {
    return jsonError(c, e);
  }
});

loanRoutes.get('/loans/:loanId', async (c) => {
  try {
    requireLending();
    const user = await requireUser(c);
    const loanId = uuid(c.req.param('loanId'));
    if (!mockChain()) await settleSent(user).catch(() => {});
    const read = await positionsRead(user);
    const loan = (await userLoans(user, read.positions)).find((l) => l.loanId === loanId);
    const history = (await loanHistory(user.id, { loanId })).items;
    if (!loan) {
      // Never call a loan closed because its lender didn't answer.
      const [row] = await getSql()<{ venue: Venue }[]>`SELECT venue FROM loans WHERE id = ${loanId}::uuid AND user_id = ${user.id}::uuid`;
      if (!row) throw new ApiError('NOT_FOUND');
      if (read.down.includes(row.venue)) throw new ApiError('UPSTREAM', { reason: 'lender_down', venues: read.down });
    }
    const usdc = await usdcFree(user);
    return c.json({ ...(loan ?? { loanId, closed: true }), usdcFreeUsd6: usdc == null ? null : toUsd6(usdc), history });
  } catch (e) {
    return jsonError(c, e);
  }
});

loanRoutes.get('/loans/ops/:opId', async (c) => {
  try {
    const user = await requireUser(c);
    const [o] = await getSql()<{ id: string; status: string; kind: Kind; loan_id: string | null; tx_sig: string | null; error: string | null; debt_usd6: bigint; fee_usd6: bigint }[]>`
      SELECT id, status, kind, loan_id, tx_sig, error, debt_usd6, fee_usd6 FROM loan_ops WHERE id = ${uuid(c.req.param('opId'))}::uuid AND user_id = ${user.id}::uuid`;
    if (!o) throw new ApiError('NOT_FOUND');
    return c.json({
      opId: o.id, status: o.status, kind: o.kind, ...(o.loan_id ? { loanId: o.loan_id } : {}),
      debtUsd6: o.debt_usd6.toString(), feeUsd6: toUsd6(o.fee_usd6),
      ...(o.tx_sig ? { explorerUrl: EXPLORER.solTx(o.tx_sig) } : {}), ...(o.error ? { error: o.error } : {}),
    });
  } catch (e) {
    return jsonError(c, e);
  }
});

// ---------- writes ----------

const OpBody = z.object({
  kind: z.enum(KINDS),
  venue: z.enum(VENUES).optional(),
  assetId: z.string().min(1).optional(),
  loanId: z.string().uuid().optional(),
  /** Collateral to add or take out, whole tokens. Absent on add/open = all free stock. */
  colQty: z.string().max(40).optional(),
  /** open on Kamino: several stocks behind one loan. Replaces assetId + colQty. */
  assets: z.array(z.object({ assetId: z.string().min(1), colQty: z.string().max(40).optional() })).min(1).max(MAX_AT_ONCE).optional(),
  /** Borrow or repay amount (micro-USDC, whole cents). */
  usd6: z.string().max(20).optional(),
  /** Repay everything owed / withdraw all of this stock. */
  all: z.boolean().optional(),
  /** The setup fee the user was shown (D49). The server refuses if the real one is more than 10% above. */
  maxFeeUsd6: z.string().max(20).optional(),
});

type Plan = { venue: Venue; loanId: string | null; assetId: string | null; steps: StoredStep[] };

const qtyOr = (qty: string | undefined, cap: bigint, decimals: number) => {
  if (!qty) return cap;
  const r = qtyToRaw(qty, decimals);
  if (r == null || r <= 0n || r > cap) throw new ApiError('VALIDATION', { issues: [{ path: ['colQty'], message: 'invalid' }] });
  return r;
};
const wholeCents = (usd6: string | undefined) => {
  const v = parseUsd6(usd6, 'usd6');
  if (v % 10_000n !== 0n) throw new ApiError('VALIDATION', { issues: [{ path: ['usd6'], message: 'whole_cents' }] });
  return v;
};

/**
 * A new loan: Jupiter opens a position for one stock; Kamino adds one or more stocks to the wallet's one account, where they back
 * the loan together. Kamino refuses a borrow in the same tx as a stock that is new to the account (checked on mainnet 23 Dec:
 * InvalidAccountInput 6006), so each new stock is its own step and the borrow comes last.
 */
async function planOpen(user: User, b: z.infer<typeof OpBody>, venue: Venue, markets: LoanMarket[], loans: LoanJson[]): Promise<Plan> {
  const asked = b.assets ?? (b.assetId ? [{ assetId: b.assetId, colQty: b.colQty }] : []);
  if (!asked.length || new Set(asked.map((a) => a.assetId)).size !== asked.length) throw new ApiError('VALIDATION', { reason: 'asset_required' });
  if (venue === 'jupiter' && asked.length > 1) throw new ApiError('VALIDATION', { reason: 'one_stock_per_jupiter_loan' });
  const existing = venue === 'kamino' ? loans.find((l) => l.venue === 'kamino') : undefined;
  const has = (assetId: string) => !!existing?.collateral.some((c) => c.assetId === assetId);
  if ((existing?.collateral.length ?? 0) + asked.filter((a) => !has(a.assetId)).length > MAX_STOCKS) throw new ApiError('VALIDATION', { reason: 'too_many_stocks' });
  const picks = await Promise.all(asked.map(async (a) => {
    const market = markets.find((m) => m.venue === venue && m.assetId === a.assetId);
    const mint = verifiedMint(a.assetId, 'solana');
    if (!market || !mint) throw new ApiError('FEATURE_OFF', { reason: 'not_lendable' });
    if (market.paused) throw new ApiError('LENDING_PAUSED');
    const add = qtyOr(a.colQty, await freeRaw(user, a.assetId), mint.decimals);
    if (add <= 0n) throw new ApiError('NOT_FOUND', { reason: 'nothing_held' });
    // The lender judges the loan by its own price, so we do too.
    const price = market.priceUsd6 || ((await jupiterPriceUsd6(mint.mint)) ?? 0n);
    return { assetId: a.assetId, market, decimals: mint.decimals, add, limit: limitPart(valueOf(add, mint.decimals, price), market.maxLtvBps) };
  }));
  const debt = wholeCents(b.usd6);
  const room = roomUnder(picks.reduce((t, p) => t + p.limit, BigInt(existing?.borrowLimitUsd6 ?? '0')), BigInt(existing?.owedUsd6 ?? '0'));
  if (debt > room) throw new ApiError('OVER_BORROW_LIMIT', { maxUsd6: room.toString() });
  const kaminoAcct = !!existing || (venue === 'kamino' && !mockChain() && !!user.solAddress && (await hasKaminoObligation(user.solAddress)));
  const setup = venue === 'jupiter' || !kaminoAcct;
  const { minBorrowUsd6, availableUsd6 } = picks[0]!.market;
  const fee = setup ? await setupFeeEstimate(venue) : 0n;
  const min = minBorrowUsd6 > fee + 1_000_000n ? minBorrowUsd6 : fee + 1_000_000n;
  if (debt < min) throw new ApiError('VALIDATION', { reason: 'below_min_borrow', minUsd6: min.toString() });
  if (debt > availableUsd6) throw new ApiError('OVER_BORROW_LIMIT', { reason: 'lender_short', maxUsd6: availableUsd6.toString() });
  const step = (p: (typeof picks)[number], colRaw: bigint, debtUsd6: bigint, assetId?: string) => stepJson({ venue, marketRef: p.market.ref, positionRef: '0', decimals: p.decimals, colRaw, debtUsd6, ...(assetId ? { assetId } : {}), needsUsdc: debtUsd6 > 0n, setup });
  const first = picks[0]!;
  const steps = venue === 'jupiter' || (picks.length === 1 && has(first.assetId))
    ? [step(first, first.add, debt, first.assetId)]
    : [...picks.map((p) => step(p, p.add, 0n, p.assetId)), step(first, 0n, debt)];
  return { venue, loanId: existing?.loanId ?? null, assetId: first.assetId, steps };
}

/** Validate the request against live terms and turn it into lender steps. */
async function plan(user: User, b: z.infer<typeof OpBody>): Promise<Plan> {
  const markets = await loanMarkets();
  const loans = await userLoans(user, await positionsOf(user));
  const loan: LoanJson | undefined = b.loanId ? loans.find((l) => l.loanId === b.loanId) : undefined;
  if (b.loanId && !loan) throw new ApiError('NOT_FOUND', { reason: 'loan_not_found' });
  const venue: Venue = loan?.venue ?? b.venue ?? 'jupiter';
  const assetId = b.assetId ?? (loan?.collateral.length === 1 ? loan.collateral[0]!.assetId : undefined) ?? null;
  const market: LoanMarket | undefined = assetId ? markets.find((m) => m.venue === venue && m.assetId === assetId) : undefined;
  if (b.kind === 'open') return planOpen(user, b, venue, markets, loans);
  if (b.kind === 'add' && !market) throw new ApiError('FEATURE_OFF', { reason: 'not_lendable' });
  if (market?.paused && b.kind !== 'repay') throw new ApiError('LENDING_PAUSED');
  const mint = assetId ? verifiedMint(assetId, 'solana') : undefined;
  const jupRef = (ref: string) => { const [vault, pos] = ref.split(':'); return { vault: vault!, pos: pos! }; };

  // Collateral amount for add / withdraw.
  const colRaw = (cap: bigint) => {
    if (!mint) throw new ApiError('VALIDATION', { reason: 'asset_required' });
    return qtyOr(b.colQty, cap, mint.decimals);
  };
  const base = { venue, ...(assetId ? { assetId } : {}), decimals: mint?.decimals ?? 6, colRaw: 0n, debtUsd6: 0n } as const;

  if (!loan) throw new ApiError('VALIDATION', { reason: 'loan_required' });
  const ref = venue === 'jupiter' ? jupRef(await loanRef(loan.loanId)) : null;
  const jupMarket = ref?.vault ?? '';
  const pos = ref?.pos ?? '0';
  const owed = BigInt(loan.owedUsd6);

  if (b.kind === 'borrow') {
    const debt = wholeCents(b.usd6);
    const room = BigInt(loan.borrowRoomUsd6);
    if (debt > room) throw new ApiError('OVER_BORROW_LIMIT', { maxUsd6: room.toString() });
    const from = markets.find((m) => m.venue === venue && loan.collateral.some((x) => x.assetId === m.assetId));
    if (from?.paused) throw new ApiError('LENDING_PAUSED');
    if (from && debt > from.availableUsd6) throw new ApiError('OVER_BORROW_LIMIT', { reason: 'lender_short', maxUsd6: from.availableUsd6.toString() });
    const reserve = venue === 'kamino' ? from?.ref ?? '' : jupMarket;
    return { venue, loanId: loan.loanId, assetId: null, steps: [stepJson({ ...base, marketRef: reserve, positionRef: pos, debtUsd6: debt, needsUsdc: true })] };
  }

  if (b.kind === 'repay') {
    const usdc = await usdcFree(user);
    const all = !!b.all;
    const amount = all ? owed : parseUsd6(b.usd6, 'usd6');
    if (!all && amount > owed) throw new ApiError('VALIDATION', { reason: 'more_than_owed' });
    // "Pay all" settles interest up to the second it lands: keep a cent spare.
    if (usdc != null && usdc < amount + (all ? 10_000n : 0n)) throw new ApiError('INSUFFICIENT_FREE', { needUsd6: (amount + (all ? 10_000n : 0n)).toString(), haveUsd6: usdc.toString() });
    const reserve = venue === 'kamino' ? markets.find((m) => m.venue === 'kamino')?.ref ?? '' : jupMarket;
    return { venue, loanId: loan.loanId, assetId: null, steps: [stepJson({ ...base, marketRef: reserve, positionRef: pos, debtUsd6: -amount, debtAll: all, needsUsdc: true })] };
  }

  if (b.kind === 'add') {
    if (!market) throw new ApiError('FEATURE_OFF', { reason: 'not_lendable' });
    if (venue === 'jupiter' && loan.collateral[0]?.assetId !== assetId) throw new ApiError('VALIDATION', { reason: 'one_stock_per_jupiter_loan' });
    if (venue === 'kamino' && loan.collateral.length >= MAX_STOCKS && !loan.collateral.some((x) => x.assetId === assetId)) throw new ApiError('VALIDATION', { reason: 'too_many_stocks' });
    const add = colRaw(await freeRaw(user, assetId!));
    if (add <= 0n) throw new ApiError('NOT_FOUND', { reason: 'nothing_held' });
    return { venue, loanId: loan.loanId, assetId, steps: [stepJson({ ...base, marketRef: venue === 'kamino' ? market.ref : jupMarket, positionRef: pos, colRaw: add })] };
  }

  if (b.kind === 'withdraw') {
    const c0 = loan.collateral.find((x) => x.assetId === assetId);
    if (!c0 || !mint) throw new ApiError('VALIDATION', { reason: 'not_in_loan' });
    const cap = BigInt(c0.withdrawableRaw);
    const all = !!b.all && cap === BigInt(c0.raw);
    const out = all ? cap : colRaw(cap);
    if (out <= 0n) throw new ApiError('OVER_BORROW_LIMIT', { reason: 'withdraw_breaks_limit' });
    const reserve = venue === 'kamino' ? markets.find((m) => m.venue === 'kamino' && m.assetId === assetId)?.ref ?? '' : jupMarket;
    return { venue, loanId: loan.loanId, assetId, steps: [stepJson({ ...base, marketRef: reserve, positionRef: pos, colRaw: -out, colAll: all, needsMint: mint.mint })] };
  }

  // close: repay all, then take every stock back.
  const usdc = await usdcFree(user);
  if (owed > 0n && usdc != null && usdc < owed + 10_000n) throw new ApiError('INSUFFICIENT_FREE', { needUsd6: (owed + 10_000n).toString(), haveUsd6: usdc.toString() });
  if (venue === 'jupiter') {
    const c0 = loan.collateral[0]!;
    return { venue, loanId: loan.loanId, assetId: c0.assetId, steps: [stepJson({ ...base, assetId: c0.assetId, decimals: c0.decimals, marketRef: jupMarket, positionRef: pos, colAll: true, debtAll: owed > 0n, needsUsdc: owed > 0n, needsMint: c0.assetId ? verifiedMint(c0.assetId, 'solana')?.mint : undefined })] };
  }
  const steps = loan.collateral.map((c0, i) => {
    const reserve = markets.find((m) => m.venue === 'kamino' && m.assetId === c0.assetId)?.ref ?? '';
    return stepJson({ ...base, assetId: c0.assetId, decimals: c0.decimals, marketRef: reserve, positionRef: '0', colAll: true, debtAll: i === 0 && owed > 0n, needsUsdc: i === 0 && owed > 0n, needsMint: verifiedMint(c0.assetId, 'solana')?.mint });
  });
  return { venue, loanId: loan.loanId, assetId: loan.collateral[0]?.assetId ?? null, steps };
}

async function loanRef(loanId: string): Promise<string> {
  const [r] = await getSql()<{ venue_ref: string }[]>`SELECT venue_ref FROM loans WHERE id = ${loanId}::uuid`;
  return r?.venue_ref ?? '';
}

/** Build the tx for one stored step; remembers Jupiter's new position id for the loan row. */
async function buildStep(user: User, s: StoredStep) {
  const step = stepOf(s);
  const lender = await lenderInstructions(user.solAddress!, step);
  const built = await buildLendTx({
    owner: user.solAddress!, ixs: lender.ixs, luts: lender.luts,
    needs: { usdc: !!s.needsUsdc, ...(s.needsMint ? { mint: s.needsMint } : {}) },
    // The fee rides on the step that borrows; Kamino's rent was taken one step earlier (setupRent).
    chargeSetup: s.setup && step.debtUsd6 > 0n ? (s.setupRent ? { rentLamports: BigInt(s.setupRent) } : true) : false,
    ...(s.maxFeeUsd6 ? { maxFeeUsd6: BigInt(s.maxFeeUsd6) } : {}),
  });
  const ref = step.venue === 'jupiter' && lender.ref && step.positionRef === '0' ? `${step.marketRef}:${lender.ref}` : null;
  return { built, ref };
}

const actionOf = (txBase64: string, feePayer: string, summary: string) => ({ kind: 'sol_tx' as const, txBase64, feePayer, summary });
/** The step after a deposit: the lender's servers can be a moment behind the chain, so try a few times. */
async function buildNext(user: User, s: StoredStep) {
  for (let i = 0; ; i++) {
    try { return await buildStep(user, s); } catch (e) {
      if (i >= 3 || (e as { code?: string }).code !== 'UPSTREAM') throw e;
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}
const tokenOf = (s: StoredStep) => (s.assetId ? verifiedMint(s.assetId, 'solana')?.symbol ?? '' : '');
const summaryOf = (kind: Kind, s: StoredStep) => {
  const token = tokenOf(s);
  const usd = (u: string) => `$${rawToQty(BigInt(u.replace('-', '')), 6)}`;
  if (s.debtAll) return 'Repay your loan in full';
  if (BigInt(s.colRaw) > 0n && BigInt(s.debtUsd6) > 0n) return `Lock ${rawToQty(BigInt(s.colRaw), s.decimals)} ${token} and borrow ${usd(s.debtUsd6)}`;
  if (BigInt(s.colRaw) > 0n) return `Lock ${rawToQty(BigInt(s.colRaw), s.decimals)} ${token} as collateral`;
  if (BigInt(s.debtUsd6) > 0n) return `Borrow ${usd(s.debtUsd6)} USDC`;
  if (BigInt(s.debtUsd6) < 0n) return `Repay ${usd(s.debtUsd6)} USDC`;
  return kind === 'close' || s.colAll ? `Take back your ${token}` : `Take back ${rawToQty(-BigInt(s.colRaw), s.decimals)} ${token}`;
};

loanRoutes.post('/loans/ops', async (c) => {
  try {
    requireCsrf(c);
    requireLending();
    const user = await requireUser(c);
    const b = OpBody.parse(await c.req.json());
    const sql = getSql();
    if (!mockChain()) await settleSent(user).catch(() => {});
    const [busy] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM loan_ops WHERE user_id = ${user.id}::uuid AND status = 'sent'`;
    if (busy?.n) throw new ApiError('VALIDATION', { reason: 'busy' });
    const p = await plan(user, b);
    const opId = newId();

    if (mockChain()) {
      // MOCK_CHAIN: the book is the lender. Record the whole op as done.
      const ref = p.venue === 'kamino' ? 'xstocks' : `${p.steps[0]!.marketRef}:${p.loanId ? (await loanRef(p.loanId)).split(':')[1] : Date.now() % 100_000}`;
      const loanId = p.loanId ?? (await loanIdFor(user.id, p.venue, ref));
      const loan = (await userLoans(user)).find((l) => l.loanId === loanId);
      let moved = 0n;
      for (const s of p.steps.map(stepOf)) {
        const asset = s.assetId ?? p.assetId ?? loan?.collateral[0]?.assetId ?? null;
        const colRaw = s.colAll ? -BigInt(loan?.collateral.find((x) => x.assetId === asset)?.raw ?? '0') : s.colRaw;
        const debt = s.debtAll ? -BigInt(loan?.owedUsd6 ?? '0') : s.debtUsd6;
        moved += debt;
        const fee = s.setup && debt > 0n ? await setupFeeEstimate(p.venue) : 0n;
        await sql`INSERT INTO loan_ops (id, user_id, loan_id, venue, kind, asset_id, col_raw, debt_usd6, fee_usd6, steps, status, created_at, finished_at)
          VALUES (${newId()}::uuid, ${user.id}::uuid, ${loanId}::uuid, ${p.venue}, ${b.kind}, ${asset}, ${colRaw.toString()}, ${debt.toString()}::bigint, ${fee.toString()}::bigint, '[]'::jsonb, 'done', now(), now())`;
      }
      if (b.kind === 'close') await sql`UPDATE loans SET closed_at = now() WHERE id = ${loanId}::uuid`;
      await logLoan(user.id, b.kind, loanId, p.steps, p.assetId, moved);
      return c.json({ opId, status: 'done', loanId });
    }

    if (!user.solAddress) throw new ApiError('NO_SOLANA_RECIPIENT', { reason: 'no_solana_wallet' });
    const maxFee = b.maxFeeUsd6 && /^\d+$/.test(b.maxFeeUsd6) ? BigInt(b.maxFeeUsd6) + BigInt(b.maxFeeUsd6) / 10n + 10_000n : undefined;
    const end = p.steps.length - 1;
    // The agreed setup fee is checked on the step that charges it: the last one.
    if (maxFee != null) p.steps[end] = { ...p.steps[end]!, maxFeeUsd6: maxFee.toString() };
    const { built, ref } = await buildStep(user, p.steps[0]!);
    const steps = p.steps.map((s, i) => ({ ...s, ...(i === 0 && ref ? { ref } : {}), ...(i === end && i > 0 && s.setup ? { setupRent: built.rentLamports.toString() } : {}) }));
    // A step they never signed is dropped here; its tx can't be sent through us any more.
    await sql`UPDATE loan_ops SET status = 'failed', error = 'replaced' WHERE user_id = ${user.id}::uuid AND status = 'signing'`;
    await sql`INSERT INTO loan_ops (id, user_id, loan_id, venue, kind, asset_id, fee_usd6, steps, step, status, msg_hash, created_at)
      VALUES (${opId}::uuid, ${user.id}::uuid, ${p.loanId}, ${p.venue}, ${b.kind}, ${p.assetId}, ${built.feeUsd6.toString()}::bigint,
        ${sql.json(steps as never)}, 0, 'signing', ${built.msgHash}, now())`;
    return c.json({
      opId, step: 1, steps: steps.length, feeUsd6: toUsd6(built.feeUsd6),
      action: actionOf(built.txBase64, built.feePayer, summaryOf(b.kind, steps[0]!)),
    });
  } catch (e) {
    return jsonError(c, e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);
  }
});

loanRoutes.post('/loans/ops/:opId/submit', async (c) => {
  const sql = getSql();
  let opId: string | null = null;
  let sent = false; // it may be on chain: settleSent() decides, never us
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    const { signedTx } = z.object({ signedTx: z.string().min(1) }).parse(await c.req.json());
    const [o] = await sql<OpRow[]>`SELECT ${opCols()} FROM loan_ops WHERE id = ${uuid(c.req.param('opId'))}::uuid AND user_id = ${user.id}::uuid`;
    if (!o) throw new ApiError('NOT_FOUND');
    if (o.status !== 'signing' || !o.msg_hash) throw new ApiError('VALIDATION', { reason: 'not_signing' });
    o.steps[o.step] = { ...o.steps[o.step]!, sentAt: new Date().toISOString(), ...(txIdOf(signedTx) ? { sig: txIdOf(signedTx)! } : {}) };
    const mine = await sql`UPDATE loan_ops SET status = 'sent', steps = ${sql.json(o.steps as never)} WHERE id = ${o.id}::uuid AND status = 'signing' AND step = ${o.step} RETURNING id`;
    if (!mine.length) throw new ApiError('VALIDATION', { reason: 'not_signing' });
    opId = o.id;
    let sig: string, booked: Awaited<ReturnType<typeof bookStep>>;
    try {
      sig = await submitSigned(signedTx, o.msg_hash);
      sent = true;
      booked = await bookStep(user, o, sig);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      const never = !sent && (code === 'BAD_SIGNATURE' || code === 'TX_REVERTED' || /simulation failed/i.test((e as Error).message ?? ''));
      if (never) throw code ? e : new ApiError('TX_REVERTED', { chain: 'solana', reason: 'refused' });
      sent = true;
      throw new ApiError('TX_NOT_FOUND', { chain: 'solana', reason: 'still_confirming' });
    }
    sent = false;
    if (!booked) return c.json({ status: 'done', loanId: o.loan_id ?? '', explorerUrl: EXPLORER.solTx(sig), usdcDeltaUsd6: '0' });
    if (booked.last) return c.json({ status: 'done', loanId: booked.loanId, explorerUrl: EXPLORER.solTx(sig), usdcDeltaUsd6: booked.usdcDelta.toString() });

    // Next lender step. What landed is already booked: if this fails, the stock is safe in the loan and they can borrow from its page.
    const next = o.steps[o.step + 1]!;
    const { built } = await buildNext(user, next).catch((e) => { throw new ApiError((e as ApiError).code === 'PRICE_MOVED' ? 'PRICE_MOVED' : 'UPSTREAM', { ...((e as ApiError).details as object ?? {}), reason: 'next_step', loanId: booked!.loanId }); });
    await sql`UPDATE loan_ops SET msg_hash = ${built.msgHash}, fee_usd6 = fee_usd6 + ${built.feeUsd6.toString()}::bigint WHERE id = ${o.id}::uuid AND status = 'signing'`;
    return c.json({ status: 'next', loanId: booked.loanId, step: o.step + 2, steps: o.steps.length, explorerUrl: EXPLORER.solTx(sig),
      action: actionOf(built.txBase64, built.feePayer, summaryOf(o.kind, next)) });
  } catch (e) {
    if (opId && !sent) {
      const msg = e instanceof ApiError ? e.code : (e as Error).message;
      await sql`UPDATE loan_ops SET status = 'failed', error = ${msg.slice(0, 300)} WHERE id = ${opId}::uuid AND status <> 'done'`.catch(() => {});
    }
    return jsonError(c, e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);
  }
});

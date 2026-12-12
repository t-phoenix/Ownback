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
import { logEvent } from '../lib/buy-pipeline.js';
import { jupiterPriceUsd6, rawToQty } from '../lib/jupiter-price.js';
import { submitSigned, tokenBalanceRaw, tokenDeltaInTx } from '../lib/jupiter-swap.js';
import { qtyToRaw } from '../lib/qty.js';
import { heldRaw } from './sells.js';
import { borrowRoomUsd6, maxDebtUsd6, setupFeeUsd6, valueOf } from '../lib/lend/math.js';
import { buildLendTx } from '../lib/lend/tx.js';
import { lockedByAsset, loanIdFor, positionsOf, userLoans, type LoanJson } from '../lib/lend/loans.js';
import {
  VENUES, VENUE_LABEL, hasKaminoObligation, lenderInstructions, lendingEnabled, loanMarkets, type LendStep, type LoanMarket, type Venue,
} from '../lib/lend/venues.js';

export const loanRoutes = new Hono();
const SOL_USDC = USDC.solana.value;
const WSOL = 'So11111111111111111111111111111111111111112';
/** Rent the lenders took in the 9 Dec mainnet simulation (Jupiter position, Kamino obligation + user LUT). Estimate only; the exact fee is measured per tx. */
const SETUP_RENT_LAMPORTS: Record<Venue, bigint> = { jupiter: 17_299_960n, kamino: 24_465_280n };
/** Keep borrows 0.5 points under the lender's max: our price and the lender's oracle differ slightly. */
const LTV_BUFFER_BPS = 50;
const KINDS = ['open', 'borrow', 'repay', 'add', 'withdraw', 'close'] as const;
type Kind = (typeof KINDS)[number];
const EVENT: Record<Kind, string> = {
  open: 'loan_opened', borrow: 'loan_borrowed', repay: 'loan_repaid', add: 'loan_collateral_added', withdraw: 'loan_collateral_withdrawn', close: 'loan_closed',
};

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

const stepJson = (s: LendStep & { needsUsdc?: boolean; needsMint?: string; setup?: boolean; setupRent?: string }) => ({ ...s, colRaw: s.colRaw.toString(), debtUsd6: s.debtUsd6.toString() });
type StoredStep = ReturnType<typeof stepJson>;
const stepOf = (j: StoredStep) => ({ ...j, colRaw: BigInt(j.colRaw), debtUsd6: BigInt(j.debtUsd6) });

// ---------- reads ----------

/** Lenders for one stock, the user's free amount and any loan already holding it. */
loanRoutes.get('/loans/markets', async (c) => {
  try {
    requireLending();
    const user = await requireUser(c);
    const assetId = c.req.query('assetId') ?? '';
    const mint = verifiedMint(assetId, 'solana');
    if (!mint) throw new ApiError('FEATURE_OFF');
    const [markets, free, price, loans, kaminoAcct] = await Promise.all([
      loanMarkets(), freeRaw(user, assetId), jupiterPriceUsd6(mint.mint), userLoans(user),
      !mockChain() && user.solAddress ? hasKaminoObligation(user.solAddress).catch(() => false) : Promise.resolve(false),
    ]);
    const mine = markets.filter((m) => m.assetId === assetId);
    const fees = Object.fromEntries(await Promise.all(VENUES.map(async (v) => [v, await setupFeeEstimate(v)] as const)));
    const best = mine.filter((m) => !m.paused).sort((a, b) => a.rateBps - b.rateBps)[0];
    return c.json({
      assetId, name: assetDisplayName(assetId), ...iconField(assetId), token: mint.symbol, decimals: mint.decimals,
      freeRaw: free.toString(), freeQty: rawToQty(free, mint.decimals), priceUsd6: toUsd6(price ?? 0n),
      lenders: mine.map((m) => {
        const loan = loans.find((l) => l.venue === m.venue && (m.venue === 'kamino' || l.collateral.some((x) => x.assetId === assetId)));
        return {
          venue: m.venue, label: VENUE_LABEL[m.venue], maxLtvBps: m.maxLtvBps, liqLtvBps: m.liqLtvBps, rateBps: m.rateBps,
          minBorrowUsd6: toUsd6(m.minBorrowUsd6), availableUsd6: toUsd6(m.availableUsd6), paused: m.paused,
          recommended: best?.venue === m.venue,
          // Kamino keeps one account per wallet: the fee is only for the first loan there.
          setupFeeUsd6: toUsd6(m.venue === 'kamino' && (kaminoAcct || loan) ? 0n : fees[m.venue] ?? 0n),
          ...(loan ? { loanId: loan.loanId } : {}),
        };
      }),
    });
  } catch (e) {
    return jsonError(c, e);
  }
});

loanRoutes.get('/loans', async (c) => {
  try {
    if (!lendingEnabled()) return c.json({ enabled: false, loans: [], owedUsd6: '0' });
    const user = await requireUser(c);
    const loans = await userLoans(user);
    const owed = loans.reduce((s, l) => s + BigInt(l.owedUsd6), 0n);
    return c.json({ enabled: true, loans, owedUsd6: toUsd6(owed) });
  } catch (e) {
    return jsonError(c, e);
  }
});

loanRoutes.get('/loans/:loanId', async (c) => {
  try {
    requireLending();
    const user = await requireUser(c);
    const loanId = c.req.param('loanId');
    const loan = (await userLoans(user)).find((l) => l.loanId === loanId);
    const sql = getSql();
    const ops = await sql<{ id: string; kind: Kind; asset_id: string | null; col_raw: string; debt_usd6: bigint; fee_usd6: bigint; tx_sig: string | null; finished_at: Date | null }[]>`
      SELECT id, kind, asset_id, col_raw, debt_usd6, fee_usd6, tx_sig, finished_at FROM loan_ops
      WHERE loan_id = ${loanId}::uuid AND user_id = ${user.id}::uuid AND status = 'done' ORDER BY created_at DESC LIMIT 30`;
    if (!loan && !ops.length) throw new ApiError('NOT_FOUND');
    const [usdc] = await Promise.all([usdcFree(user)]);
    return c.json({
      ...(loan ?? { loanId, closed: true }),
      usdcFreeUsd6: usdc == null ? null : toUsd6(usdc),
      history: ops.map((o) => {
        const m = o.asset_id ? verifiedMint(o.asset_id, 'solana') : undefined;
        return {
          id: o.id, kind: o.kind, at: (o.finished_at ?? new Date()).toISOString(),
          ...(m && o.col_raw !== '0' ? { token: m.symbol, qty: rawToQty(BigInt(o.col_raw), m.decimals) } : {}),
          debtUsd6: o.debt_usd6.toString(), feeUsd6: toUsd6(o.fee_usd6),
          ...(o.tx_sig ? { explorerUrl: EXPLORER.solTx(o.tx_sig) } : {}),
        };
      }),
    });
  } catch (e) {
    return jsonError(c, e);
  }
});

loanRoutes.get('/loans/ops/:opId', async (c) => {
  try {
    const user = await requireUser(c);
    const [o] = await getSql()<{ id: string; status: string; kind: Kind; loan_id: string | null; tx_sig: string | null; error: string | null; debt_usd6: bigint; fee_usd6: bigint }[]>`
      SELECT id, status, kind, loan_id, tx_sig, error, debt_usd6, fee_usd6 FROM loan_ops WHERE id = ${c.req.param('opId')}::uuid AND user_id = ${user.id}::uuid`;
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
  /** Borrow or repay amount (micro-USDC, whole cents). */
  usd6: z.string().max(20).optional(),
  /** Repay everything owed / withdraw all of this stock. */
  all: z.boolean().optional(),
  /** The setup fee the user was shown (D49). The server refuses if the real one is more than 10% above. */
  maxFeeUsd6: z.string().max(20).optional(),
});

type Plan = { venue: Venue; loanId: string | null; assetId: string | null; steps: StoredStep[] };

/** Validate the request against live terms and turn it into lender steps. */
async function plan(user: User, b: z.infer<typeof OpBody>): Promise<Plan> {
  const markets = await loanMarkets();
  const loans = await userLoans(user);
  const loan: LoanJson | undefined = b.loanId ? loans.find((l) => l.loanId === b.loanId) : undefined;
  if (b.loanId && !loan) throw new ApiError('NOT_FOUND', { reason: 'loan_not_found' });
  const venue: Venue = loan?.venue ?? b.venue ?? 'jupiter';
  const assetId = b.assetId ?? (loan?.collateral.length === 1 ? loan.collateral[0]!.assetId : undefined) ?? null;
  const market: LoanMarket | undefined = assetId ? markets.find((m) => m.venue === venue && m.assetId === assetId) : undefined;
  if (['open', 'add'].includes(b.kind) && !market) throw new ApiError('FEATURE_OFF', { reason: 'not_lendable' });
  if (market?.paused && b.kind !== 'repay') throw new ApiError('LENDING_PAUSED');
  const mint = assetId ? verifiedMint(assetId, 'solana') : undefined;
  const price = mint ? (await jupiterPriceUsd6(mint.mint)) ?? 0n : 0n;
  const jupRef = (ref: string) => { const [vault, pos] = ref.split(':'); return { vault: vault!, pos: pos! }; };

  // Collateral amount for open / add / withdraw.
  const colRaw = async (cap: bigint) => {
    if (!mint) throw new ApiError('VALIDATION', { reason: 'asset_required' });
    if (!b.colQty) return cap;
    const r = qtyToRaw(b.colQty, mint.decimals);
    if (r == null || r <= 0n || r > cap) throw new ApiError('VALIDATION', { issues: [{ path: ['colQty'], message: 'invalid' }] });
    return r;
  };
  const base = { venue, decimals: mint?.decimals ?? 6, colRaw: 0n, debtUsd6: 0n } as const;

  if (b.kind === 'open' || (b.kind === 'add' && b.usd6)) {
    // open: new loan (Jupiter: new position; Kamino: the wallet's one account, created if missing).
    const free = await freeRaw(user, assetId!);
    const add = await colRaw(free);
    if (add <= 0n) throw new ApiError('NOT_FOUND', { reason: 'nothing_held' });
    const debt = parseUsd6(b.usd6, 'usd6');
    if (debt % 10_000n !== 0n) throw new ApiError('VALIDATION', { issues: [{ path: ['usd6'], message: 'whole_cents' }] });
    const existing = venue === 'kamino' ? loans.find((l) => l.venue === 'kamino') : undefined;
    const kaminoAcct = venue === 'kamino' && !mockChain() && user.solAddress ? !!existing || (await hasKaminoObligation(user.solAddress)) : !!existing;
    const newAccount = venue === 'jupiter' || !kaminoAcct;
    const value = valueOf(add, mint!.decimals, price);
    const room = existing
      ? BigInt(existing.borrowRoomUsd6) + maxDebtUsd6(value, market!.maxLtvBps - LTV_BUFFER_BPS)
      : maxDebtUsd6(value, market!.maxLtvBps - LTV_BUFFER_BPS);
    if (debt > room) throw new ApiError('OVER_BORROW_LIMIT', { maxUsd6: room.toString() });
    const fee = newAccount ? await setupFeeEstimate(venue) : 0n;
    const min = market!.minBorrowUsd6 > fee + 1_000_000n ? market!.minBorrowUsd6 : fee + 1_000_000n;
    if (debt < min) throw new ApiError('VALIDATION', { reason: 'below_min_borrow', minUsd6: min.toString() });
    if (debt > market!.availableUsd6) throw new ApiError('OVER_BORROW_LIMIT', { reason: 'lender_short', maxUsd6: market!.availableUsd6.toString() });
    const s = { ...base, marketRef: market!.ref, positionRef: '0', needsUsdc: true, setup: newAccount };
    const steps = venue === 'kamino' && !kaminoAcct
      ? [stepJson({ ...s, colRaw: add }), stepJson({ ...s, debtUsd6: debt })] // Kamino borrow needs the account the deposit creates
      : [stepJson({ ...s, colRaw: add, debtUsd6: debt })];
    return { venue, loanId: existing?.loanId ?? null, assetId, steps };
  }

  if (!loan) throw new ApiError('VALIDATION', { reason: 'loan_required' });
  const ref = venue === 'jupiter' ? jupRef(await loanRef(loan.loanId)) : null;
  const jupMarket = ref?.vault ?? '';
  const pos = ref?.pos ?? '0';
  const owed = BigInt(loan.owedUsd6);

  if (b.kind === 'borrow') {
    const debt = parseUsd6(b.usd6, 'usd6');
    if (debt % 10_000n !== 0n) throw new ApiError('VALIDATION', { issues: [{ path: ['usd6'], message: 'whole_cents' }] });
    const room = borrowRoomUsd6(BigInt(loan.collateralUsd6), owed, loan.maxLtvBps - LTV_BUFFER_BPS);
    if (debt > room) throw new ApiError('OVER_BORROW_LIMIT', { maxUsd6: room.toString() });
    const reserve = venue === 'kamino' ? markets.find((m) => m.venue === 'kamino' && m.assetId === loan.collateral[0]?.assetId)?.ref ?? '' : jupMarket;
    return { venue, loanId: loan.loanId, assetId: null, steps: [stepJson({ ...base, marketRef: reserve, positionRef: pos, debtUsd6: debt, needsUsdc: true })] };
  }

  if (b.kind === 'repay') {
    const usdc = await usdcFree(user);
    const all = !!b.all;
    const amount = all ? owed : parseUsd6(b.usd6, 'usd6');
    if (!all && amount > owed) throw new ApiError('VALIDATION', { reason: 'more_than_owed' });
    // "Pay all" settles interest up to the second it lands: keep a cent spare.
    if (usdc != null && usdc < amount + (all ? 10_000n : 0n)) throw new ApiError('INSUFFICIENT_FREE', { needUsd6: (amount + (all ? 10_000n : 0n)).toString(), haveUsd6: usdc.toString() });
    const reserve = venue === 'kamino' ? markets.find((m) => m.venue === 'kamino')!.ref : jupMarket;
    return { venue, loanId: loan.loanId, assetId: null, steps: [stepJson({ ...base, marketRef: reserve, positionRef: pos, debtUsd6: -amount, debtAll: all, needsUsdc: true })] };
  }

  if (b.kind === 'add') {
    if (!market) throw new ApiError('FEATURE_OFF', { reason: 'not_lendable' });
    if (venue === 'jupiter' && loan.collateral[0]?.assetId !== assetId) throw new ApiError('VALIDATION', { reason: 'one_stock_per_jupiter_loan' });
    const add = await colRaw(await freeRaw(user, assetId!));
    if (add <= 0n) throw new ApiError('NOT_FOUND', { reason: 'nothing_held' });
    return { venue, loanId: loan.loanId, assetId, steps: [stepJson({ ...base, marketRef: venue === 'kamino' ? market.ref : jupMarket, positionRef: pos, colRaw: add })] };
  }

  if (b.kind === 'withdraw') {
    const c0 = loan.collateral.find((x) => x.assetId === assetId);
    if (!c0 || !mint) throw new ApiError('VALIDATION', { reason: 'not_in_loan' });
    const cap = BigInt(c0.withdrawableRaw);
    const all = !!b.all && cap === BigInt(c0.raw);
    const out = all ? cap : await colRaw(cap);
    if (out <= 0n) throw new ApiError('OVER_BORROW_LIMIT', { reason: 'withdraw_breaks_limit' });
    const reserve = venue === 'kamino' ? markets.find((m) => m.venue === 'kamino' && m.assetId === assetId)?.ref ?? '' : jupMarket;
    return { venue, loanId: loan.loanId, assetId, steps: [stepJson({ ...base, marketRef: reserve, positionRef: pos, colRaw: -out, colAll: all, needsMint: mint.mint })] };
  }

  // close: repay all, then take every stock back.
  const usdc = await usdcFree(user);
  if (owed > 0n && usdc != null && usdc < owed + 10_000n) throw new ApiError('INSUFFICIENT_FREE', { needUsd6: (owed + 10_000n).toString(), haveUsd6: usdc.toString() });
  if (venue === 'jupiter') {
    const c0 = loan.collateral[0]!;
    return { venue, loanId: loan.loanId, assetId: c0.assetId, steps: [stepJson({ ...base, decimals: c0.decimals, marketRef: jupMarket, positionRef: pos, colAll: true, debtAll: owed > 0n, needsUsdc: owed > 0n, needsMint: c0.assetId ? verifiedMint(c0.assetId, 'solana')?.mint : undefined })] };
  }
  const steps = loan.collateral.map((c0, i) => {
    const reserve = markets.find((m) => m.venue === 'kamino' && m.assetId === c0.assetId)?.ref ?? '';
    return stepJson({ ...base, decimals: c0.decimals, marketRef: reserve, positionRef: '0', colAll: true, debtAll: i === 0 && owed > 0n, needsUsdc: i === 0 && owed > 0n, needsMint: verifiedMint(c0.assetId, 'solana')?.mint });
  });
  return { venue, loanId: loan.loanId, assetId: loan.collateral[0]?.assetId ?? null, steps };
}

async function loanRef(loanId: string): Promise<string> {
  const [r] = await getSql()<{ venue_ref: string }[]>`SELECT venue_ref FROM loans WHERE id = ${loanId}::uuid`;
  return r?.venue_ref ?? '';
}

/** Build the tx for one stored step; remembers Jupiter's new position id for the loan row. */
async function buildStep(user: User, s: StoredStep, maxFeeUsd6: bigint | undefined) {
  const step = stepOf(s);
  const lender = await lenderInstructions(user.solAddress!, step);
  const built = await buildLendTx({
    owner: user.solAddress!, ixs: lender.ixs, luts: lender.luts,
    needs: { usdc: !!s.needsUsdc, ...(s.needsMint ? { mint: s.needsMint } : {}) },
    // The fee rides on the step that borrows; Kamino's rent was taken one step earlier (setupRent).
    chargeSetup: s.setup && step.debtUsd6 > 0n ? (s.setupRent ? { rentLamports: BigInt(s.setupRent) } : true) : false,
    ...(maxFeeUsd6 != null ? { maxFeeUsd6 } : {}),
  });
  const ref = step.venue === 'jupiter' && lender.ref && step.positionRef === '0' ? `${step.marketRef}:${lender.ref}` : null;
  return { built, ref };
}

const actionOf = (txBase64: string, feePayer: string, summary: string) => ({ kind: 'sol_tx' as const, txBase64, feePayer, summary });
const summaryOf = (kind: Kind, s: StoredStep, token: string) => {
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
    const [busy] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM loan_ops WHERE user_id = ${user.id}::uuid AND status IN ('signing', 'sent') AND created_at > now() - interval '2 minutes'`;
    if (busy?.n) throw new ApiError('VALIDATION', { reason: 'busy' });
    const p = await plan(user, b);
    const opId = newId();
    const token = p.assetId ? verifiedMint(p.assetId, 'solana')?.symbol ?? '' : '';

    if (mockChain()) {
      // MOCK_CHAIN: the book is the lender. Record the whole op as done.
      const ref = p.venue === 'kamino' ? 'xstocks' : `${p.steps[0]!.marketRef}:${p.loanId ? (await loanRef(p.loanId)).split(':')[1] : Date.now() % 100_000}`;
      const loanId = p.loanId ?? (await loanIdFor(user.id, p.venue, ref));
      const loan = (await userLoans(user)).find((l) => l.loanId === loanId);
      for (const s of p.steps.map(stepOf)) {
        const asset = p.assetId ?? loan?.collateral[0]?.assetId ?? null;
        const colRaw = s.colAll ? -BigInt(loan?.collateral.find((x) => x.assetId === asset)?.raw ?? '0') : s.colRaw;
        const debt = s.debtAll ? -BigInt(loan?.owedUsd6 ?? '0') : s.debtUsd6;
        const fee = s.setup && debt > 0n ? await setupFeeEstimate(p.venue) : 0n;
        await sql`INSERT INTO loan_ops (id, user_id, loan_id, venue, kind, asset_id, col_raw, debt_usd6, fee_usd6, steps, status, created_at, finished_at)
          VALUES (${newId()}::uuid, ${user.id}::uuid, ${loanId}::uuid, ${p.venue}, ${b.kind}, ${asset}, ${colRaw.toString()}, ${debt.toString()}::bigint, ${fee.toString()}::bigint, '[]'::jsonb, 'done', now(), now())`;
      }
      if (b.kind === 'close') await sql`UPDATE loans SET closed_at = now() WHERE id = ${loanId}::uuid`;
      await logEvent(user.id, EVENT[b.kind], { assetId: p.assetId, usd6: b.usd6 ?? null }, `/loans/${loanId}`);
      return c.json({ opId, status: 'done', loanId });
    }

    if (!user.solAddress) throw new ApiError('NO_SOLANA_RECIPIENT', { reason: 'no_solana_wallet' });
    const maxFee = b.maxFeeUsd6 && /^\d+$/.test(b.maxFeeUsd6) ? BigInt(b.maxFeeUsd6) + BigInt(b.maxFeeUsd6) / 10n + 10_000n : undefined;
    const { built, ref } = await buildStep(user, p.steps[0]!, maxFee);
    const steps = p.steps.map((s, i) => (i === 0 && ref ? { ...s, ref } : i === 1 && s.setup ? { ...s, setupRent: built.rentLamports.toString() } : s));
    await sql`INSERT INTO loan_ops (id, user_id, loan_id, venue, kind, asset_id, fee_usd6, steps, step, status, msg_hash, created_at)
      VALUES (${opId}::uuid, ${user.id}::uuid, ${p.loanId}, ${p.venue}, ${b.kind}, ${p.assetId}, ${built.feeUsd6.toString()}::bigint,
        ${sql.json(steps as never)}, 0, 'signing', ${built.msgHash}, now())`;
    return c.json({
      opId, step: 1, steps: steps.length, feeUsd6: toUsd6(built.feeUsd6),
      action: actionOf(built.txBase64, built.feePayer, summaryOf(b.kind, steps[0]!, token)),
    });
  } catch (e) {
    return jsonError(c, e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);
  }
});

loanRoutes.post('/loans/ops/:opId/submit', async (c) => {
  const sql = getSql();
  let opId: string | null = null;
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    const { signedTx } = z.object({ signedTx: z.string().min(1) }).parse(await c.req.json());
    const [o] = await sql<{ id: string; loan_id: string | null; venue: Venue; kind: Kind; asset_id: string | null; steps: (StoredStep & { ref?: string })[]; step: number; status: string; msg_hash: string | null; col_raw: string; debt_usd6: bigint; fee_usd6: bigint }[]>`
      SELECT id, loan_id, venue, kind, asset_id, steps, step, status, msg_hash, col_raw, debt_usd6, fee_usd6 FROM loan_ops
      WHERE id = ${c.req.param('opId')}::uuid AND user_id = ${user.id}::uuid`;
    if (!o) throw new ApiError('NOT_FOUND');
    if (o.status !== 'signing' || !o.msg_hash) throw new ApiError('VALIDATION', { reason: 'not_signing' });
    opId = o.id;
    await sql`UPDATE loan_ops SET status = 'sent' WHERE id = ${o.id}::uuid`;
    const sig = await submitSigned(signedTx, o.msg_hash);

    // What really moved, from the tx: USDC in/out of the wallet (fee excluded) and stock in/out.
    const s = o.steps[o.step]!;
    const usdcDelta = await tokenDeltaInTx(sig, user.solAddress!, SOL_USDC);
    const stepFee = o.step === 0 ? BigInt(o.fee_usd6) : 0n;
    const debtDelta = BigInt(s.debtUsd6) > 0n ? BigInt(s.debtUsd6) : usdcDelta < 0n && (s.debtAll || BigInt(s.debtUsd6) < 0n) ? usdcDelta + stepFee : 0n;
    const assetId = o.asset_id ?? null;
    const mint = assetId ? verifiedMint(assetId, 'solana') : undefined;
    const stockDelta = mint && (BigInt(s.colRaw) !== 0n || s.colAll) ? -(await tokenDeltaInTx(sig, user.solAddress!, mint.mint)) : 0n;
    const colRaw = BigInt(o.col_raw) + stockDelta;
    const debt = BigInt(o.debt_usd6) + debtDelta;

    let loanId = o.loan_id;
    if (!loanId) loanId = await loanIdFor(user.id, o.venue, o.venue === 'kamino' ? 'xstocks' : s.ref ?? `${s.marketRef}:?`);

    if (o.step + 1 < o.steps.length) {
      // Next lender step (Kamino's first borrow after its account exists).
      const { built } = await buildStep(user, o.steps[o.step + 1]!, undefined);
      await sql`UPDATE loan_ops SET status = 'signing', step = ${o.step + 1}, msg_hash = ${built.msgHash}, loan_id = ${loanId}::uuid,
        col_raw = ${colRaw.toString()}, debt_usd6 = ${debt.toString()}::bigint, fee_usd6 = fee_usd6 + ${built.feeUsd6.toString()}::bigint, tx_sig = ${sig} WHERE id = ${o.id}::uuid`;
      const token = mint?.symbol ?? '';
      return c.json({ status: 'next', step: o.step + 2, steps: o.steps.length, explorerUrl: EXPLORER.solTx(sig),
        action: actionOf(built.txBase64, built.feePayer, summaryOf(o.kind, o.steps[o.step + 1]!, token)) });
    }

    await sql`UPDATE loan_ops SET status = 'done', loan_id = ${loanId}::uuid, col_raw = ${colRaw.toString()}, debt_usd6 = ${debt.toString()}::bigint,
      tx_sig = ${sig}, finished_at = now() WHERE id = ${o.id}::uuid`;
    if (o.kind === 'close') await sql`UPDATE loans SET closed_at = now() WHERE id = ${loanId}::uuid`;
    await logEvent(user.id, EVENT[o.kind], { assetId, usd6: debtDelta.toString(), tx: sig }, `/loans/${loanId}`);
    return c.json({ status: 'done', loanId, explorerUrl: EXPLORER.solTx(sig), usdcDeltaUsd6: usdcDelta.toString() });
  } catch (e) {
    if (opId) {
      const msg = e instanceof ApiError ? e.code : (e as Error).message;
      await sql`UPDATE loan_ops SET status = 'failed', error = ${msg.slice(0, 300)} WHERE id = ${opId}::uuid AND status <> 'done'`.catch(() => {});
    }
    return jsonError(c, e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);
  }
});

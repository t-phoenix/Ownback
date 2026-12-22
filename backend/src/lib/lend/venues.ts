/**
 * D49 lenders: Jupiter Lend (isolated vault per stock, position NFT) and Kamino Lend's xStocks market (one
 * cross-collateral obligation per wallet). Read live terms and positions; fetch the lender's own instructions.
 * Program ids, market and reserve layout: contracts/chain-config.md § Lending (read on-chain 9 Dec).
 */
import { PublicKey, TransactionInstruction } from '@solana/web3.js';
import { ApiError } from '../../shared/errors.js';
import { USDC } from '../../shared/chains.js';
import { listBuyableAssets } from '../../shared/assets.js';
import { envFlag } from '../env.js';
import { jupFetch, rawToQty, usdStringToUsd6 } from '../jupiter-price.js';
import { solRpc } from '../jupiter-swap.js';

export const VENUES = ['jupiter', 'kamino'] as const;
export type Venue = (typeof VENUES)[number];
export const VENUE_LABEL: Record<Venue, string> = { jupiter: 'Jupiter Lend', kamino: 'Kamino' };

export const JUP_LEND = 'https://api.jup.ag/lend/v1';
export const KAMINO_API = 'https://api.kamino.finance';
export const KAMINO_XSTOCKS_MARKET = '5wJeMrUYECGq41fxRESKALVcHnNX26TAWy4W98yULsua';
export const KAMINO_PROGRAM = 'KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD';
export const JUP_LEND_VAULTS_PROGRAM = 'jupr81YtYssSyPt8jbnGuiWon5f6x9TcDEFxYe3Bdzi';
/** Reserve.config.loanToValuePct / liquidationThresholdPct byte offsets (checked against the API's maxLtv on every read). */
const KAMINO_LTV_OFFSET = 4872;
/** Jupiter's signed-amount sentinel: repay all debt / withdraw all collateral. */
export const MIN_I128 = '-170141183460469231731687303715884105728';
/** Kamino REST takes decimal amounts; u64::MAX in token units means "all" (repay all checked on mainnet sim). */
const kaminoAll = (decimals: number) => rawToQty(18_446_744_073_709_551_615n, decimals);

const SOL_USDC = USDC.solana.value;
export const lendingEnabled = () => envFlag('LOANS_ENABLED', process.env.NODE_ENV !== 'production');
export const kaminoEnabled = () => lendingEnabled() && envFlag('KAMINO_LOANS_ENABLED', true);

export type LoanMarket = {
  venue: Venue; assetId: string; mint: string; decimals: number; symbol: string;
  /** Jupiter vault id or Kamino collateral reserve. */
  ref: string;
  maxLtvBps: number; liqLtvBps: number; rateBps: number; minBorrowUsd6: bigint; availableUsd6: bigint; paused: boolean;
  /** The lender's own price per whole token: its limits use this one, not Jupiter's. 0 = not given. */
  priceUsd6: bigint;
};
export type LoanCollateral = { assetId: string; mint: string; decimals: number; raw: bigint; valueUsd6: bigint; maxLtvBps: number; liqLtvBps: number };
export type LoanPosition = {
  venue: Venue;
  /** Jupiter `vaultId:positionId`, or 'xstocks' for the Kamino obligation (one per wallet per market). */
  ref: string;
  /** Kamino obligation address (display / explorer). */
  account?: string;
  collateral: LoanCollateral[]; collateralUsd6: bigint; debtUsd6: bigint;
  /** The lender's borrow limit for this mix (sum of value × each stock's max LTV), before our buffer. */
  limitUsd6: bigint;
  maxLtvBps: number; liqLtvBps: number; rateBps: number;
};

/** Verified Ownback asset for a Solana mint (D45: one token = one asset). */
function assetOfMint(mint: string) {
  for (const a of listBuyableAssets()) {
    const m = a.mints.find((x) => x.chain === 'solana' && x.verified && x.mint === mint);
    if (m) return { assetId: a.assetId, decimals: m.decimals, symbol: m.symbol };
  }
  return null;
}

const bps = (fraction: string | number) => Math.round(Number(fraction) * 10_000);
/** Kamino "Sf" dollar values are fixed-point ×2^60. */
const sfUsd6 = (v: string) => (BigInt(v || '0') * 1_000_000n) >> 60n;

// ---------- Jupiter Lend ----------

type JupVault = {
  id: number; address: string; supplyToken: { address: string; decimals: number; price: string }; borrowToken: { address: string };
  collateralFactor: string; liquidationThreshold: string; borrowRate: string; minimumBorrowing: string; borrowable: string;
  oracleSources?: { suspended?: boolean }[];
};
type JupPosition = { id: number; vaultId: number; supply: string; borrow: string; dustBorrow?: string; isLiquidated?: boolean; ownerAddress?: string };

let jupVaultCache: { at: number; v: Promise<JupVault[]> } | null = null;
function jupVaults(): Promise<JupVault[]> {
  if (jupVaultCache && Date.now() - jupVaultCache.at < 60_000) return jupVaultCache.v;
  const v = jupFetch(`${JUP_LEND}/borrow/vaults`, { timeoutMs: 8_000, retries: 2 }).then(async (r) => {
    if (!r.ok) throw new ApiError('UPSTREAM', { reason: 'jupiter_lend_vaults', status: r.status });
    return (await r.json()) as JupVault[];
  });
  jupVaultCache = { at: Date.now(), v };
  v.catch(() => { if (jupVaultCache?.v === v) jupVaultCache = null; });
  return v;
}

async function jupiterMarkets(): Promise<LoanMarket[]> {
  const out: LoanMarket[] = [];
  for (const v of await jupVaults()) {
    if (v.borrowToken.address !== SOL_USDC) continue;
    const a = assetOfMint(v.supplyToken.address);
    if (!a) continue;
    out.push({
      venue: 'jupiter', assetId: a.assetId, mint: v.supplyToken.address, decimals: a.decimals, symbol: a.symbol, ref: String(v.id),
      maxLtvBps: Number(v.collateralFactor) * 10, liqLtvBps: Number(v.liquidationThreshold) * 10, rateBps: Number(v.borrowRate),
      minBorrowUsd6: BigInt(v.minimumBorrowing), availableUsd6: BigInt(v.borrowable),
      paused: (v.oracleSources ?? []).some((s) => s.suspended), priceUsd6: usdStringToUsd6(v.supplyToken.price),
    });
  }
  return out;
}

async function jupiterPositions(owner: string): Promise<LoanPosition[]> {
  const [vaults, res] = await Promise.all([jupVaults(), jupFetch(`${JUP_LEND}/borrow/positions?users=${owner}`, { timeoutMs: 8_000, retries: 2 })]);
  if (!res.ok) throw new ApiError('UPSTREAM', { reason: 'jupiter_lend_positions', status: res.status });
  const list = (await res.json()) as JupPosition[];
  const out: LoanPosition[] = [];
  for (const p of Array.isArray(list) ? list : []) {
    const v = vaults.find((x) => x.id === p.vaultId);
    if (!v || v.borrowToken.address !== SOL_USDC) continue; // a partly sold loan (isLiquidated) still shows what is left
    const a = assetOfMint(v.supplyToken.address);
    const raw = BigInt(p.supply || '0');
    const debt = BigInt(p.borrow || '0') + BigInt(p.dustBorrow || '0');
    if (!a || (raw === 0n && debt === 0n)) continue;
    const value = (raw * usdStringToUsd6(v.supplyToken.price)) / 10n ** BigInt(a.decimals);
    const maxLtvBps = Number(v.collateralFactor) * 10, liqLtvBps = Number(v.liquidationThreshold) * 10;
    out.push({
      venue: 'jupiter', ref: `${v.id}:${p.id}`,
      collateral: [{ assetId: a.assetId, mint: v.supplyToken.address, decimals: a.decimals, raw, valueUsd6: value, maxLtvBps, liqLtvBps }],
      collateralUsd6: value, debtUsd6: debt, limitUsd6: (value * BigInt(maxLtvBps)) / 10_000n,
      maxLtvBps, liqLtvBps, rateBps: Number(v.borrowRate),
    });
  }
  return out;
}

type ApiIx = { programId: string; accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; data: string };
const fromJup = (i: ApiIx) => new TransactionInstruction({
  programId: new PublicKey(i.programId),
  keys: i.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
  data: Buffer.from(i.data, 'base64'),
});

/** One Jupiter `operate`: signed amounts (raw collateral, micro-USDC debt) or the MIN_I128 sentinel. Position 0 = open new. */
async function jupiterOperate(owner: string, vaultId: number, positionId: number, col: string, debt: string) {
  const res = await jupFetch(`${JUP_LEND}/borrow/operate-instructions`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, timeoutMs: 10_000, retries: 2,
    body: JSON.stringify({ vaultId, positionId, signer: owner, positionOwner: owner, colAmount: col, debtAmount: debt }),
  });
  const j = (await res.json().catch(() => ({}))) as { nftId?: number; instructions?: ApiIx[]; addressLookupTableAddresses?: string[]; message?: string };
  if (!res.ok || !j.instructions?.length) throw new ApiError('UPSTREAM', { reason: 'jupiter_lend_build', status: res.status, message: j.message });
  for (const i of j.instructions) {
    if (i.programId !== JUP_LEND_VAULTS_PROGRAM && i.programId !== 'ComputeBudget111111111111111111111111111111') {
      throw new ApiError('UPSTREAM', { reason: 'unexpected_program', programId: i.programId });
    }
  }
  return { ixs: j.instructions.map(fromJup), luts: j.addressLookupTableAddresses ?? [], ref: j.nftId != null ? String(j.nftId) : undefined };
}

// ---------- Kamino Lend (xStocks market) ----------

type KMetric = { reserve: string; liquidityToken: string; liquidityTokenMint: string; maxLtv: string; borrowApy: string; totalSupply: string; totalBorrow: string; totalSupplyUsd?: string };
/** Kamino's oracle price for a reserve's token, from its own totals (the API has no price field). */
const kPrice = (m: KMetric) => { const n = Number(m.totalSupply), usd = Number(m.totalSupplyUsd); return n > 0 && usd > 0 ? BigInt(Math.round((usd / n) * 1_000_000)) : 0n; };
let kCache: { at: number; v: Promise<{ metrics: KMetric[]; liq: Map<string, number> }> } | null = null;

/** Reserve metrics + liquidation thresholds read from the reserve accounts (the API has no liquidation LTV). */
function kaminoReserves() {
  if (kCache && Date.now() - kCache.at < 60_000) return kCache.v;
  const v = (async () => {
    const r = await fetch(`${KAMINO_API}/kamino-market/${KAMINO_XSTOCKS_MARKET}/reserves/metrics?env=mainnet-beta`, { signal: AbortSignal.timeout(8_000) });
    if (!r.ok) throw new ApiError('UPSTREAM', { reason: 'kamino_reserves', status: r.status });
    const metrics = (await r.json()) as KMetric[];
    if (!Array.isArray(metrics)) throw new ApiError('UPSTREAM', { reason: 'kamino_reserves_shape' });
    const infos = await solRpc().getMultipleAccountsInfo(metrics.map((m) => new PublicKey(m.reserve)));
    const liq = new Map<string, number>();
    metrics.forEach((m, i) => {
      const d = infos[i];
      if (!d || !d.owner.equals(new PublicKey(KAMINO_PROGRAM))) return;
      // Layout guard: the byte must equal the API's max LTV, else the layout moved and we refuse to guess.
      if (d.data[KAMINO_LTV_OFFSET] === Math.round(Number(m.maxLtv) * 100)) liq.set(m.reserve, d.data[KAMINO_LTV_OFFSET + 1]! * 100);
    });
    return { metrics, liq };
  })();
  kCache = { at: Date.now(), v };
  v.catch(() => { if (kCache?.v === v) kCache = null; });
  return v;
}

async function kaminoMarkets(): Promise<LoanMarket[]> {
  const { metrics, liq } = await kaminoReserves();
  const usdc = metrics.find((m) => m.liquidityTokenMint === SOL_USDC);
  if (!usdc) return [];
  const available = usdStringToUsd6(String(Math.max(0, Number(usdc.totalSupply) - Number(usdc.totalBorrow)).toFixed(6)));
  const out: LoanMarket[] = [];
  for (const m of metrics) {
    const a = m.liquidityTokenMint !== SOL_USDC ? assetOfMint(m.liquidityTokenMint) : null;
    const l = liq.get(m.reserve);
    if (!a || !l || Number(m.maxLtv) <= 0) continue;
    out.push({
      venue: 'kamino', assetId: a.assetId, mint: m.liquidityTokenMint, decimals: a.decimals, symbol: a.symbol, ref: m.reserve,
      maxLtvBps: bps(m.maxLtv), liqLtvBps: l, rateBps: bps(usdc.borrowApy), minBorrowUsd6: 0n, availableUsd6: available, paused: false, priceUsd6: kPrice(m),
    });
  }
  return out;
}

type KObligation = {
  obligationAddress: string;
  state: { deposits: { depositReserve: string; depositedAmount: string; marketValueSf: string }[] };
  refreshedStats: { borrowLimit: string; userTotalBorrow: string; userTotalCollateralDeposit: string; liquidationLtv: string };
};

async function kaminoObligation(owner: string): Promise<KObligation | null> {
  const r = await fetch(`${KAMINO_API}/kamino-market/${KAMINO_XSTOCKS_MARKET}/users/${owner}/obligations`, { signal: AbortSignal.timeout(8_000) });
  if (!r.ok) throw new ApiError('UPSTREAM', { reason: 'kamino_obligations', status: r.status });
  const list = (await r.json()) as KObligation[];
  return Array.isArray(list) && list[0] ? list[0] : null;
}

async function kaminoPositions(owner: string): Promise<LoanPosition[]> {
  const o = await kaminoObligation(owner);
  if (!o) return [];
  const { metrics, liq } = await kaminoReserves();
  const usdc = metrics.find((m) => m.liquidityTokenMint === SOL_USDC);
  const collateral: LoanCollateral[] = [];
  for (const d of o.state.deposits) {
    const m = metrics.find((x) => x.reserve === d.depositReserve);
    const a = m ? assetOfMint(m.liquidityTokenMint) : null;
    const raw = BigInt(d.depositedAmount || '0');
    // shortcut: cToken amount ≈ underlying (stock reserves earn ~0%, rate ≈ 1.0002); read the exchange rate if stock lending picks up.
    if (!a || raw <= 0n) continue;
    // marketValueSf is the value at the account's last on-chain refresh (can be days old): price it now, like the totals below.
    const price = kPrice(m!);
    collateral.push({
      assetId: a.assetId, mint: m!.liquidityTokenMint, decimals: a.decimals, raw, valueUsd6: price > 0n ? (raw * price) / 10n ** BigInt(a.decimals) : sfUsd6(d.marketValueSf),
      maxLtvBps: bps(m!.maxLtv), liqLtvBps: liq.get(m!.reserve) ?? 0,
    });
  }
  const s = o.refreshedStats;
  const collateralUsd6 = usdStringToUsd6(Number(s.userTotalCollateralDeposit).toFixed(6));
  const debtUsd6 = usdStringToUsd6(Number(s.userTotalBorrow).toFixed(6));
  if (!collateral.length && debtUsd6 === 0n) return [];
  const maxLtv = Number(s.userTotalCollateralDeposit) > 0 ? Number(s.borrowLimit) / Number(s.userTotalCollateralDeposit) : 0;
  return [{
    venue: 'kamino', ref: 'xstocks', account: o.obligationAddress, collateral, collateralUsd6, debtUsd6, limitUsd6: usdStringToUsd6(Number(s.borrowLimit).toFixed(6)),
    maxLtvBps: bps(maxLtv), liqLtvBps: bps(s.liquidationLtv), rateBps: usdc ? bps(usdc.borrowApy) : 0,
  }];
}

type KitIx = { programAddress: string; accounts?: { address: string; role: string }[]; data?: string };
const fromKit = (i: KitIx) => new TransactionInstruction({
  programId: new PublicKey(i.programAddress),
  keys: (i.accounts ?? []).map((a) => ({ pubkey: new PublicKey(a.address), isSigner: a.role.includes('SIGNER'), isWritable: a.role.startsWith('WRITABLE') })),
  data: Buffer.from(i.data ?? '', 'base64'),
});
const KAMINO_OK_PROGRAMS = new Set([KAMINO_PROGRAM, 'ComputeBudget111111111111111111111111111111', 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', 'AddressLookupTab1e1111111111111111111111111', '11111111111111111111111111111111']);

async function kaminoIxs(kind: 'deposit' | 'borrow' | 'repay' | 'withdraw', owner: string, reserve: string, amount: string) {
  const res = await fetch(`${KAMINO_API}/ktx/klend/${kind}-instructions`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ wallet: owner, market: KAMINO_XSTOCKS_MARKET, reserve, amount }),
  });
  const j = (await res.json().catch(() => ({}))) as { instructions?: KitIx[]; lutsByAddress?: Record<string, string[]>; message?: string; code?: string };
  if (!res.ok || !j.instructions?.length) throw new ApiError('UPSTREAM', { reason: 'kamino_build', kind, status: res.status, code: j.code, message: j.message });
  for (const i of j.instructions) if (!KAMINO_OK_PROGRAMS.has(i.programAddress)) throw new ApiError('UPSTREAM', { reason: 'unexpected_program', programId: i.programAddress });
  return { ixs: j.instructions.map(fromKit), luts: Object.keys(j.lutsByAddress ?? {}) };
}

// ---------- shared surface ----------

/** Tests only. */
export function _resetLendCache() { jupVaultCache = null; kCache = null; }

export async function loanMarkets(): Promise<LoanMarket[]> {
  if (!lendingEnabled()) return [];
  const [j, k] = await Promise.all([
    jupiterMarkets().catch(() => [] as LoanMarket[]),
    kaminoEnabled() ? kaminoMarkets().catch(() => [] as LoanMarket[]) : Promise.resolve([] as LoanMarket[]),
  ]);
  return [...j, ...k];
}

/** Live positions per lender. A lender that doesn't answer is named in `down`, so the others still show. */
export async function readPositions(owner: string, venues: readonly Venue[] = VENUES): Promise<{ positions: LoanPosition[]; down: Venue[] }> {
  const ask = venues.filter((v) => v !== 'kamino' || kaminoEnabled());
  const got = await Promise.allSettled(ask.map((v) => (v === 'jupiter' ? jupiterPositions(owner) : kaminoPositions(owner))));
  return { positions: got.flatMap((g) => (g.status === 'fulfilled' ? g.value : [])), down: ask.filter((_, i) => got[i]!.status === 'rejected') };
}

/** Every live position, or an error when a lender didn't answer (nobody should act on half a picture). */
export async function loanPositions(owner: string, venues?: readonly Venue[]): Promise<LoanPosition[]> {
  const r = await readPositions(owner, venues);
  if (r.down.length) throw new ApiError('UPSTREAM', { reason: 'lender_down', venues: r.down });
  return r.positions;
}

export async function hasKaminoObligation(owner: string): Promise<boolean> {
  return !!(await kaminoObligation(owner));
}

/** One lender step. Signed amounts: col in raw tokens, debt in micro-USDC; `all` uses the lender's sentinel. */
export type LendStep = {
  venue: Venue;
  /** Jupiter vault id or Kamino reserve of the collateral. */
  marketRef: string;
  /** Jupiter position id ('0' = new); Kamino: unused. */
  positionRef: string;
  decimals: number;
  colRaw: bigint; debtUsd6: bigint; colAll?: boolean; debtAll?: boolean;
};

const usd6Decimal = (u: bigint) => rawToQty(u, 6);

/** The lender's own instructions for one step (no fee payer yet). */
export async function lenderInstructions(owner: string, s: LendStep): Promise<{ ixs: TransactionInstruction[]; luts: string[]; ref?: string }> {
  if (s.venue === 'jupiter') {
    const col = s.colAll ? MIN_I128 : s.colRaw.toString();
    const debt = s.debtAll ? MIN_I128 : s.debtUsd6.toString();
    return jupiterOperate(owner, Number(s.marketRef), Number(s.positionRef || 0), col, debt);
  }
  const { metrics } = await kaminoReserves();
  const usdc = metrics.find((m) => m.liquidityTokenMint === SOL_USDC);
  if (!usdc) throw new ApiError('UPSTREAM', { reason: 'kamino_no_usdc_reserve' });
  const parts: { ixs: TransactionInstruction[]; luts: string[] }[] = [];
  // Order: repay before withdraw (frees room), deposit before borrow (adds room).
  if (s.colRaw > 0n) parts.push(await kaminoIxs('deposit', owner, s.marketRef, rawToQty(s.colRaw, s.decimals)));
  if (s.debtAll || s.debtUsd6 < 0n) parts.push(await kaminoIxs('repay', owner, usdc.reserve, s.debtAll ? kaminoAll(6) : usd6Decimal(-s.debtUsd6)));
  if (s.debtUsd6 > 0n) parts.push(await kaminoIxs('borrow', owner, usdc.reserve, usd6Decimal(s.debtUsd6)));
  if (s.colAll || s.colRaw < 0n) parts.push(await kaminoIxs('withdraw', owner, s.marketRef, s.colAll ? kaminoAll(s.decimals) : rawToQty(-s.colRaw, s.decimals)));
  // One compute-budget ix is enough; keep the first.
  const cb = 'ComputeBudget111111111111111111111111111111';
  let seen = false;
  const ixs = parts.flatMap((p) => p.ixs).filter((i) => {
    if (i.programId.toBase58() !== cb) return true;
    if (seen) return false;
    seen = true;
    return true;
  });
  return { ixs, luts: [...new Set(parts.flatMap((p) => p.luts))] };
}

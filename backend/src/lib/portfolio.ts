/**
 * What the user owns, from the chain (real mode) or from the book (MOCK_CHAIN). One source for /home and /holdings.
 * Dollars = Arc wallet USDC + Solana USDC; tokens = verified Solana mints priced by Jupiter.
 */
import { PublicKey } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { getSql } from '../db/client.js';
import { USDC } from '../shared/chains.js';
import { listBuyableAssets, verifiedMint } from '../shared/assets.js';
import { assetDisplayName } from './asset-name.js';
import { mockChain } from './env.js';
import { jupiterPricesUsd6, rawToQty, valueUsd6 } from './jupiter-price.js';
import { solRpc } from './jupiter-swap.js';

export const WSOL = 'So11111111111111111111111111111111111111112';
import { freeByChain } from './wallet-sync.js';
import { qtyToRaw } from './qty.js';
import { lockedByAsset, positionsRead } from './lend/loans.js';

/**
 * `raw` is what sits in the wallet (free to sell or send). `lockedRaw` is locked as loan collateral (D49);
 * `qty` and `valueUsd6` count both, because the user still owns it.
 */
export type Held = { assetId: string; name: string; token: string; chain: 'solana'; mint: string; decimals: number; raw: bigint; lockedRaw: bigint; qty: string; freeQty: string; priceUsd6: bigint; valueUsd6: bigint };
type User = { id: string; evmAddress?: string | null; solAddress?: string | null };

/** Raw balances of every token account the owner has, keyed by mint (both token programs). */
async function solBalances(owner: string): Promise<Map<string, bigint>> {
  const out = new Map<string, bigint>();
  const c = solRpc();
  const both = await Promise.all([TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].map((programId) => c.getParsedTokenAccountsByOwner(new PublicKey(owner), { programId })));
  for (const res of both) {
    for (const a of res.value) {
      const info = (a.account.data as { parsed: { info: { mint: string; tokenAmount: { amount: string } } } }).parsed.info;
      out.set(info.mint, (out.get(info.mint) ?? 0n) + BigInt(info.tokenAmount.amount));
    }
  }
  return out;
}

async function bookBalances(userId: string): Promise<Map<string, bigint>> {
  const sql = getSql();
  const rows = await sql<{ asset_id: string; bought: string; sold: string }[]>`
    SELECT b.asset_id, COALESCE(SUM(b.qty), 0)::text AS bought,
      COALESCE((SELECT SUM(s.qty::numeric) FROM sells s WHERE s.user_id = ${userId}::uuid AND s.asset_id = b.asset_id AND s.status = 'done'), 0)::text AS sold
    FROM buy_entries b WHERE b.user_id = ${userId}::uuid AND b.status = 'bought' GROUP BY b.asset_id
  `;
  const out = new Map<string, bigint>();
  for (const r of rows) {
    const m = verifiedMint(r.asset_id, 'solana');
    if (!m) continue;
    const raw = (qtyToRaw(r.bought, m.decimals) ?? 0n) - (qtyToRaw(r.sold, m.decimals) ?? 0n);
    if (raw > 0n) out.set(m.mint, raw);
  }
  return out;
}

type Portfolio = Awaited<ReturnType<typeof readPortfolio>>;
const PORTFOLIO_TTL_MS = 10_000;
const recent = new Map<string, { at: number; p: Promise<Portfolio> }>();

/**
 * Display only (Home, Holdings): one read per user shared by concurrent requests and reused for 10s.
 * `fresh` (the PWA sends Cache-Control: no-cache right after a buy, sell or deposit) skips the reuse.
 */
export function portfolio(user: User, opts: { fresh?: boolean } = {}): Promise<Portfolio> {
  const hit = recent.get(user.id);
  if (hit && !opts.fresh && Date.now() - hit.at < PORTFOLIO_TTL_MS) return hit.p;
  const p = readPortfolio(user);
  recent.set(user.id, { at: Date.now(), p });
  p.catch(() => { if (recent.get(user.id)?.p === p) recent.delete(user.id); });
  for (const [k, v] of recent) if (Date.now() - v.at > PORTFOLIO_TTL_MS) recent.delete(k); // keep the map small
  return p;
}

async function readPortfolio(user: User) {
  const live = !mockChain() && !!user.solAddress;
  const [balances, arc, lent, solRead] = await Promise.all([
    live ? solBalances(user.solAddress!).catch(() => null) : bookBalances(user.id),
    freeByChain(user as Parameters<typeof freeByChain>[0]),
    positionsRead(user).catch(() => null),
    // D50: SOL the buyer holds to pay gas themselves (Holdings → Crypto).
    live ? solRpc().getBalance(new PublicKey(user.solAddress!)).then(BigInt).catch(() => null) : Promise.resolve(0n),
  ]);
  const solLamports = solRead ?? 0n;
  const loans = lent?.positions ?? null; // a lender that is down hides its loans, so say the numbers may be out of date
  const stale = balances === null || loans === null || lent!.down.length > 0;
  // Rewards need to tell "empty" from "couldn't read" (docs/20): true only when every balance came from the chain.
  const complete = !stale && solRead !== null && (mockChain() || !user.evmAddress || arc.live);
  const bal = balances ?? new Map<string, bigint>();
  const locked = lockedByAsset(loans ?? []);
  const owns = listBuyableAssets().flatMap((a) => {
    const m = a.mints.find((x) => x.chain === 'solana' && x.verified);
    if (!m) return [];
    const inBook = bal.get(m.mint) ?? 0n;
    const lock = locked.get(a.assetId) ?? 0n;
    // Live: the wallet no longer holds locked stock. Mock: the book still counts it, so take it out of the free part.
    const raw = live ? inBook : inBook > lock ? inBook - lock : 0n;
    const lockedRaw = live ? lock : inBook < lock ? inBook : lock;
    return raw + lockedRaw > 0n ? [{ a, m, raw, lockedRaw }] : [];
  });
  const prices = await jupiterPricesUsd6([...owns.map((o) => o.m.mint), ...(solLamports > 0n ? [WSOL] : [])], { display: true });
  const solPriceUsd6 = prices.get(WSOL) ?? 0n;
  const sol = { lamports: solLamports, priceUsd6: solPriceUsd6, valueUsd6: valueUsd6(solLamports, 9, solPriceUsd6) };
  const held: Held[] = [];
  for (const { a, m, raw, lockedRaw } of owns) {
    const price = prices.get(m.mint) ?? 0n;
    held.push({
      assetId: a.assetId, name: assetDisplayName(a.assetId), token: m.symbol, chain: 'solana', mint: m.mint,
      decimals: m.decimals, raw, lockedRaw, qty: rawToQty(raw + lockedRaw, m.decimals), freeQty: rawToQty(raw, m.decimals),
      priceUsd6: price, valueUsd6: valueUsd6(raw + lockedRaw, m.decimals, price),
    });
  }
  held.sort((x, y) => (y.valueUsd6 > x.valueUsd6 ? 1 : -1));
  const solUsdc = live ? bal.get(USDC.solana.value) ?? 0n : 0n;
  const owned = held.reduce((s, h) => s + h.valueUsd6, 0n);
  const owedUsd6 = (loans ?? []).reduce((t, l) => t + l.debtUsd6, 0n);
  return { sol, held, owned, arcUsdc: arc.total, solUsdc, dollars: arc.total + solUsdc, arriving: arc.arriving, byChain: arc.byChain, stale, complete, loans: loans ?? [], owedUsd6 };
}

/**
 * Rebuild database/registry/liquid-assets.json: the tokens that reliably trade (backend/api-contract.md § Receipts and activity).
 * A token is listed when a $50 buy routes on Jupiter within the default fee cap (10x a jar's $5, so a jar always fits).
 * An unanswered quote is asked again and never removes a token that was already listed; only a measured failure does.
 * Run: npm run liquid:list   (then commit the file)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { marketAssets } from '../src/lib/markets/catalog.js';
import { JUP_BASE, jupFetch, jupiterPricesUsd6, jupiterQuoteTry, routeFeeUsd6, valueUsd6 } from '../src/lib/jupiter-price.js';
import { liquidPath } from '../src/lib/registry/paths.js';
import type { LiquidAsset, LiquidFile } from '../src/lib/registry/types.js';
import { DEFAULT_MAX_FEE_BPS } from '../src/shared/timing.js';
import { USDC } from '../src/shared/chains.js';

// shortcut: tokens under this much pooled money aren't quoted (saves ~1,800 calls); lower it if small pools start passing
const MIN_LIQUIDITY_USD = 1_000;
const SIZE = 50_000_000n;
const PACE_MS = 1_000; // Jupiter allows about one call a second on our key

const all = marketAssets();
const old = existsSync(liquidPath()) ? (JSON.parse(readFileSync(liquidPath(), 'utf8')) as LiquidFile).assets : [];
const before = new Map(old.map((a) => [a.assetId, a]));

const liquidity = new Map<string, number>();
for (let i = 0; i < all.length; i += 100) {
  const res = await jupFetch(`${JUP_BASE}/tokens/v2/search?query=${all.slice(i, i + 100).map((a) => a.mint).join(',')}`);
  if (!res.ok) throw new Error(`token data ${res.status}: nothing written`);
  for (const r of (await res.json()) as { id: string; liquidity?: number }[]) liquidity.set(r.id, r.liquidity ?? 0);
}

const queue = all.filter((a) => before.has(a.assetId) || (liquidity.get(a.mint) ?? 0) >= MIN_LIQUIDITY_USD);
const prices = await jupiterPricesUsd6(queue.map((a) => a.mint));
console.log(`${all.length} verified tokens, checking ${queue.length}`);

const out: LiquidAsset[] = [];
let todo = queue;
for (let pass = 1; pass <= 4 && todo.length; pass++) {
  const unanswered: typeof todo = [];
  for (const a of todo) {
    await new Promise((r) => setTimeout(r, PACE_MS));
    const t = await jupiterQuoteTry({ inputMint: USDC.solana.value, outputMint: a.mint, amountRaw: SIZE, retries: 0 });
    const price = prices.get(a.mint);
    if ((!t.q && t.miss !== 'no_route') || (t.q && !price)) { unanswered.push(a); continue; }
    const usd = Math.round(liquidity.get(a.mint) ?? 0);
    const bps = t.q ? Number((routeFeeUsd6(SIZE, valueUsd6(BigInt(t.q.outAmount), a.decimals, price!)) * 10_000n) / SIZE) : null;
    const ok = bps != null && bps <= DEFAULT_MAX_FEE_BPS;
    console.log(ok ? 'ok  ' : 'drop', a.token.padEnd(9), `$${usd.toLocaleString()}`.padStart(12), bps == null ? 'no route' : `${bps} bps`);
    if (ok) out.push({ assetId: a.assetId, symbol: a.token, feeBps: bps, liquidityUsd: usd });
  }
  todo = unanswered;
}
// Never lose a token to silence: keep the old entry, or stop if we have nothing to go on.
for (const a of todo) {
  const old = before.get(a.assetId);
  console.log(old ? 'keep' : 'none', a.token, 'no answer');
  if (old) out.push(old);
}
if (todo.some((a) => !before.has(a.assetId))) throw new Error('some tokens never answered: nothing written, run it again');
if (out.length < before.size / 2) throw new Error(`only ${out.length} of ${before.size} still pass: looks like an outage, nothing written`);
out.sort((a, b) => b.liquidityUsd - a.liquidityUsd);
writeFileSync(liquidPath(), `${JSON.stringify({ checkedAt: new Date().toISOString(), rule: '$50 buy within the 5% fee cap on Jupiter', assets: out } satisfies LiquidFile, null, 1)}\n`);
console.log(`${out.length} listed (was ${before.size})`);
process.exit(0);

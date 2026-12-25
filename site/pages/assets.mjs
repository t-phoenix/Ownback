// Writes lib/assets.json: the tokens on /stocks, from the registry's weekly liquidity check plus a price snapshot.
// Run after `cd backend && npm run liquid:list`:  pnpm assets && pnpm pages
import { readFileSync, writeFileSync } from 'node:fs';
import { fetchPrices } from '../lib/prices.js';

const reg = (f) => JSON.parse(readFileSync(new URL(`../../database/registry/${f}`, import.meta.url)));
const NAMES = { 'co:gme': 'GameStop', 'co:dfdv': 'DeFi Development', 'co:mstr': 'Strategy (MicroStrategy)', 'co:ibm': 'IBM', 'co:chad': 'DeFi Development preferred', 'idx:nasdaq100': 'Nasdaq-100' };

const liquid = reg('liquid-assets.json');
const curated = reg('assets-curated.json').assets;
const byId = new Map(curated.map((a) => [a.assetId, a]));
const verified = curated.flatMap((a) => a.mints.filter((m) => m.chain === 'solana' && m.verified));

const assets = liquid.assets.map((l) => {
  const a = byId.get(l.assetId), m = a.mints.find((x) => x.chain === 'solana' && x.verified && x.symbol === l.symbol);
  if (!m) throw new Error(`${l.assetId}: no verified Solana token called ${l.symbol}`);
  return { symbol: l.symbol, name: NAMES[l.assetId] || a.name, class: a.class, issuer: m.issuer, mint: m.mint, costBps: l.feeBps, poolUsd: l.liquidityUsd };
});
const prices = await fetchPrices(assets);
if (Object.keys(prices).length < assets.length / 2) throw new Error('most prices are missing: nothing written');
const out = {
  checkedAt: liquid.checkedAt, pricedAt: new Date().toISOString(), tokensChecked: verified.length,
  byIssuer: verified.reduce((n, m) => ({ ...n, [m.issuer]: (n[m.issuer] || 0) + 1 }), {}),
  assets: assets.map((a) => ({ ...a, ...prices[a.symbol] })),
};
writeFileSync(new URL('../lib/assets.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
console.log(`${assets.length} tokens, ${Object.keys(prices).length} priced`);

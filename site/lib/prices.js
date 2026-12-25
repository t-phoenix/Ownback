// Token price, 24h change and the real share price, from Jupiter's public price API.
// shortcut: one request, so at most 50 tokens; split the list if /stocks grows past that.
const num = (v) => (Number.isFinite(Number(v)) && v !== null ? Number(v) : null);

export async function fetchPrices(assets) {
  const r = await fetch(`https://lite-api.jup.ag/price/v3?ids=${assets.map((a) => a.mint).join(',')}`, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`price API ${r.status}`);
  const body = await r.json();
  const out = {};
  for (const a of assets) {
    const p = body[a.mint], price = num(p?.usdPrice);
    if (!(price > 0)) continue;
    const share = num(p.stockData?.price);
    out[a.symbol] = { price, change: num(p.priceChange24h), share: share > 0 ? share : null };
  }
  return out;
}

// Daily Discover radar: pulls Google Trends "trending now" RSS, keeps the topics Ownback can write
// a sharp, honest guide about (brands people buy, stocks, gold, IPOs), and writes a brief.
// Run: pnpm trends            (geos from TREND_GEOS, default IN,GB,AE,SG)
// Out: ../business/content/discover/YYYY-MM-DD.md  (a human picks one and publishes within ~4 hours)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const prices = JSON.parse(readFileSync(new URL('./prices.json', import.meta.url)));
const GEOS = (process.env.TREND_GEOS || 'IN,GB,AE,SG').split(',');

// Topics we have real expertise on. Discover judges expertise topic by topic (Feb 2026 core update).
const BRANDS = Object.values(prices.brands).flatMap((b) => [b.name, b.ticker]);
const TERMS = [
  ...BRANDS, 'iphone', 'macbook', 'airpods', 'samsung', 'nvidia', 'tsmc', 'google', 'microsoft', 'meta',
  'gold', 'silver', 'stock', 'share price', 'ipo', 'sensex', 'nifty', 'nasdaq', 'dow', 'market crash',
  'dividend', 'earnings', 'results', 'usdc', 'stablecoin', 'tokenized', 'xstocks', 'sip', 'mutual fund',
  'salary', 'sale', 'black friday', 'big billion', 'price hike', 'subscription',
];
const re = new RegExp(`\\b(${TERMS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');

export function parse(xml) {
  const tag = (s, t) => (s.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1]?.trim() || '';
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, s]) => ({
    title: tag(s, 'title'), traffic: tag(s, 'ht:approx_traffic'), news: tag(s, 'ht:news_item_title'), url: tag(s, 'ht:news_item_url'),
  }));
}
export const relevant = (t) => re.test(`${t.title} ${t.news}`);

if (import.meta.url === `file://${process.argv[1]}`) {
  const day = new Date().toISOString().slice(0, 10);
  const rows = [];
  for (const geo of GEOS) {
    const res = await fetch(`https://trends.google.com/trending/rss?geo=${geo}`);
    if (!res.ok) { console.error(`${geo}: HTTP ${res.status}`); continue; }
    for (const t of parse(await res.text())) rows.push({ geo, ...t, hit: relevant(t) });
  }
  const hits = rows.filter((r) => r.hit);
  const line = (r) => `| ${r.geo} | **${r.title}** | ${r.traffic} | ${r.news ? `[${r.news.replace(/\|/g, '/')}](${r.url})` : ''} |`;
  const md = `# Discover radar · ${day}

Geos: ${GEOS.join(', ')}. ${hits.length} of ${rows.length} trending topics touch what Ownback knows.

## Write about one of these (publish within ~4 hours)

${hits.length ? `| Geo | Topic | Searches | Top story |\n|---|---|---|---|\n${hits.map(line).join('\n')}` : '_Nothing on-topic today. Skip: an off-topic trend post hurts Discover more than no post._'}

**Angle test before you write** (all must be yes): Does it connect spending to owning (the brand, its suppliers, its stock)? Can we add a number nobody else has (the what-if calculator, a supply-chain split)? Is the headline true without the article? Then add the page to \`site/pages/build.mjs\` with \`date\`, \`dateLabel\` and a 1200×675 \`image\`, run \`pnpm pages\`, push.

## Everything trending (for spotting angles the filter missed)

| Geo | Topic | Searches | Top story |
|---|---|---|---|
${rows.filter((r) => !r.hit).map(line).join('\n')}
`;
  const dir = new URL('../../business/content/discover/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(`${day}.md`, dir), md);
  console.log(`${hits.length} on-topic of ${rows.length} → business/content/discover/${day}.md`);
}

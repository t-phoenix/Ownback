import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { grow, ride, worstFall } from '../public/js/whatif-math.js';
import { fetchPrices } from '../lib/prices.js';

const pub = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
const prices = JSON.parse(readFileSync(new URL('../pages/prices.json', import.meta.url), 'utf8'));
const sitemap = pub('sitemap.xml');
const PAGES = {
  '/': 'index.html',
  ...Object.fromEntries([
    'stocks', 'rewards', 'learn', 'about', 'what-if',
    'learn/crypto-basics', 'learn/tokenized-stocks', 'learn/are-tokenized-stocks-safe', 'learn/how-to-buy-tokenized-stocks',
    'learn/tokenized-sp500', 'learn/tokenized-gold', 'learn/xstocks-vs-ondo', 'learn/buy-us-stocks-from-abroad',
    'learn/what-is-a-stock-back-app', 'learn/whos-behind-your-iphone', 'compare/ownback-vs-stash-stock-back', 'compare/ownback-vs-acorns',
  ].map((p) => [`/${p}`, `${p}.html`])),
};
const all = Object.entries(PAGES).map(([path, file]) => ({ path, html: pub(file) }));

test('the founder story matches the price data', () => {
  const r = grow(prices.brands.apple, 825, 2016);
  assert.equal(r.spent, 8250);
  assert.equal(Math.round(r.value), 38224);
});

test('the race: the maths adds up, and every contender has a full price history', () => {
  assert.deepEqual(ride([1, 2, 4], 10, 1), [{ value: 10, paid: 10 }, { value: 30, paid: 20 }]);
  assert.deepEqual(ride([1, 2, 4], 10, 1, true).at(-1), { value: 20, paid: 10 });
  assert.equal(worstFall([9, 10, 5, 20, 15], 1), .5);
  const { closes } = JSON.parse(pub('closes.json')), home = pub('index.html');
  const symbols = [...home.matchAll(/class="tile" data-s="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(symbols.length >= 16);
  for (const s of symbols) { assert.equal(closes[s]?.length, 144, s); assert.ok(closes[s].every((c) => c > 0), s); }
  for (const [, m] of home.matchAll(/class="ticket" data-m="([^"]+)"/g)) if (m !== 'receipt') for (const s of m.split(',')) assert.ok(symbols.includes(s), s);
  const items = JSON.parse(home.match(/id="labdata">(.*?)<\/script>/s)[1]).items;
  for (const it of items) { assert.ok(symbols.includes(it.symbol), it.name); assert.ok(home.includes(`id="g-${it.icon}"`), it.icon); }
});

test('home works without scripts: the receipt, all four steps and the stack are in the HTML', () => {
  const home = pub('index.html');
  for (const s of ['$8,250', 'Launch the app', '01 Add a purchase', '02 Save a share', '03 Approve the buy', '04 Own it', 'Solidity', 'Jupiter', 'xStocks']) assert.ok(home.includes(s), s);
});

for (const [path, file] of Object.entries(PAGES)) {
  test(`${path}: one h1, own canonical, in the sitemap, FAQ schema matches the page`, () => {
    const html = pub(file);
    const url = `https://www.ownback.tech${path}`;
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
    assert.ok(html.includes(`<link rel="canonical" href="${path === '/' ? 'https://www.ownback.tech/' : url}">`));
    assert.ok(sitemap.includes(`<loc>${path === '/' ? 'https://www.ownback.tech/' : url}</loc>`));
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    const faq = ld['@graph'].find((n) => n['@type'] === 'FAQPage');
    assert.equal(faq?.mainEntity.length ?? 0, (html.match(/<details>/g) || []).length);
    assert.ok(html.includes('max-image-preview:large'), 'Discover large previews');
    if (html.includes('class="cover"')) assert.match(html, /<img class="cover" src="\/img\/guides\/[a-z-]+\.jpg"[^>]+width="1200" height="675"/);
    if (ld['@graph'].some((n) => n['@type'] === 'Article')) assert.ok(pub('feed.xml').includes(`<link>${url}</link>`), 'in the RSS feed');
    assert.ok(!/fonts\.googleapis/.test(html), 'fonts are self-hosted');
    assert.ok(!/India|Mumbai|₹/.test(html), 'borderless copy');
  });
}

test('the opened phone: five layers, and a green dot only on what the app offers', () => {
  const home = pub('index.html');
  const part = home.slice(home.indexOf('id="inside"'), home.indexOf('</section>', home.indexOf('id="inside"')));
  assert.equal(part.match(/\/img\/phone\//g).length, 5);
  const own = [...part.matchAll(/<li class="([^"]*)"[^>]*><b>([^<]+)/g)].filter((m) => m[1].split(' ').includes('own')).map((m) => m[2]);
  assert.deepEqual(own, ['Apple', 'Gold', 'TSMC', 'SK hynix', 'Broadcom']);
});

test('every internal link, image and script exists', () => {
  for (const { path, html } of [...all, { path: '/story', html: pub('story.html') }]) {
    for (const [, u] of html.matchAll(/(?:href|src)="(\/[^"#]*)/g)) {
      if (u.startsWith('/_vercel') || u === '/') continue;
      assert.ok([u, `${u}.html`].some((f) => existsSync(new URL(`../public${f}`, import.meta.url))), `${path} links to ${u}`);
    }
  }
});

test('titles and descriptions are unique and fit a search result', () => {
  const pick = (re) => all.map(({ path, html }) => [path, html.match(re)[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"')]);
  const titles = pick(/<title>(.*?)<\/title>/), descs = pick(/<meta name="description" content="(.*?)">/);
  assert.equal(new Set(titles.map((t) => t[1])).size, all.length);
  for (const [path, t] of titles) assert.ok(t.replace(/ · Ownback$/, '').length <= 75, `${path} title is ${t.length}`);
  for (const [path, d] of descs) assert.ok(d.length >= 70 && d.length <= 185, `${path} description is ${d.length}`);
});

test('claims stay true: who can use it, no old offer, no missing values', () => {
  for (const { path, html } of all) {
    assert.ok(html.includes('US, UK, Canada, Australia or sanctioned countries'), `${path} says who can’t use it`);
    assert.ok(!/first 1,000 people|anywhere except|undefined|NaN|\[object|\$\{/.test(html), `${path} has old or broken copy`);
  }
});

test('/stocks lists every asset in the snapshot, and only priced mints from the registry', () => {
  const data = JSON.parse(readFileSync(new URL('../lib/assets.json', import.meta.url), 'utf8')), html = pub('stocks.html');
  assert.equal((html.match(/data-px="/g) || []).length, data.assets.length);
  for (const a of data.assets) assert.ok(html.includes(`data-px="${a.symbol}"`));
});

test('fetchPrices keeps good rows and drops bad ones', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ m1: { usdPrice: 10, priceChange24h: null, stockData: { price: 11 } }, m2: { usdPrice: 0 } })));
  assert.deepEqual(await fetchPrices([{ symbol: 'A', mint: 'm1' }, { symbol: 'B', mint: 'm2' }, { symbol: 'C', mint: 'm3' }]), { A: { price: 10, change: null, share: 11 } });
});

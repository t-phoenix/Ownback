import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grow } from '../public/js/whatif-math.js';

const pub = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
const prices = JSON.parse(readFileSync(new URL('../pages/prices.json', import.meta.url), 'utf8'));
const sitemap = pub('sitemap.xml');
const PAGES = {
  '/': 'index.html',
  '/what-if': 'what-if.html',
  '/learn/what-is-a-stock-back-app': 'learn/what-is-a-stock-back-app.html',
  '/learn/tokenized-stocks': 'learn/tokenized-stocks.html',
  '/learn/whos-behind-your-iphone': 'learn/whos-behind-your-iphone.html',
  '/compare/ownback-vs-stash-stock-back': 'compare/ownback-vs-stash-stock-back.html',
  '/compare/ownback-vs-acorns': 'compare/ownback-vs-acorns.html',
};

test('the founder story matches the price data', () => {
  const r = grow(prices.brands.apple, 825, 2016);
  assert.equal(r.spent, 8250);
  assert.equal(Math.round(r.value), 38224);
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
    assert.equal(faq.mainEntity.length, (html.match(/<details>/g) || []).length);
    assert.ok(html.includes('max-image-preview:large'), 'Discover large previews');
    if (path !== '/') assert.match(html, /<img class="cover" src="\/img\/guides\/[a-z-]+\.jpg"[^>]+width="1200" height="675"/);
    if (path !== '/') assert.ok(pub('feed.xml').includes(`<link>${url}</link>`), 'in the RSS feed');
    assert.ok(!/fonts\.googleapis/.test(html), 'fonts are self-hosted');
    assert.ok(!/India|Mumbai|₹/.test(html), 'borderless copy');
  });
}

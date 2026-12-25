// The shell every page shares: head, header, footer, and the numbers from lib/assets.json.
import { readFileSync } from 'node:fs';

export const SITE = 'https://www.ownback.tech';
export const APP = 'https://app.ownback.tech';
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export const ldJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

// ---------- who can use it: one wording everywhere ----------
// xStocks (xstocks.fi) isn't offered to residents of these four, or of sanctioned places. Checked 25 Dec 2026.
export const NOT_FOR = 'the US, UK, Canada, Australia or sanctioned countries';
export const DISCLAIMER = `Not financial, legal or tax advice. Prices fall as well as rise, and you can lose money. Tokenized stocks track a share; they don’t make you a registered shareholder. Not available to residents of ${NOT_FOR}. Other countries have their own rules, so check yours first.`;

// ---------- measured data ----------
export const data = JSON.parse(readFileSync(new URL('../lib/assets.json', import.meta.url)));
export const asset = Object.fromEntries(data.assets.map((a) => [a.symbol, a]));
const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const checkedLabel = day(data.checkedAt), pricedLabel = day(data.pricedAt);

export const tier = (a) => (a.poolUsd >= 100_000 && a.costBps <= 150 ? 'easy' : a.poolUsd >= 10_000 ? 'ok' : 'thin');
export const tiers = { easy: [], ok: [], thin: [] };
for (const a of data.assets) tiers[tier(a)].push(a);

export const price = (n) => (n == null ? '–' : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const pct = (n) => {
  if (n == null) return '–';
  const s = Math.abs(n).toFixed(2);
  return `${s === '0.00' ? '' : n > 0 ? '+' : '−'}${s}%`;
};
export const gap = (a) => (a.price && a.share ? (a.price / a.share - 1) * 100 : null);
export const cost = (bps) => (bps < 10 ? 'under 0.1%' : `${(bps / 100).toFixed(1)}%`);
export const costUsd = (bps) => (bps < 10 ? 'under $0.05' : `$${((bps / 10_000) * 50).toFixed(2)}`);
export const pool = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);
export const maxGap = (list) => Math.max(...list.map((a) => Math.abs(gap(a) ?? 0)));

// ---------- shell ----------
export const MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 8a24 24 0 1 0 24 24H32z" fill="#0F7B4F"/><path d="M37 3a24 24 0 0 1 24 24H37z" fill="#E9B949"/></svg>';
const NAV = [['/stocks', 'Stocks'], ['/learn', 'Learn'], ['/rewards', 'Rewards'], ['/about', 'About']];
const FOOT = [
  ['Buy', [['/stocks', 'Stocks you can trade'], ['/learn/tokenized-sp500', 'S&P 500'], ['/learn/tokenized-gold', 'Gold'], ['/rewards', 'Rewards']]],
  ['Learn', [['/learn/crypto-basics', 'New to crypto'], ['/learn/tokenized-stocks', 'Tokenized stocks'], ['/learn/are-tokenized-stocks-safe', 'Risks'], ['/learn/how-to-buy-tokenized-stocks', 'How to buy']]],
  ['Ownback', [['/about', 'About'], ['/what-if', 'What-if calculator'], ['/story', 'The film'], ['mailto:contact@ownback.tech', 'contact@ownback.tech']]],
  ['Legal', [[`${APP}/risks`, 'Risks'], [`${APP}/terms`, 'Terms'], [`${APP}/privacy`, 'Privacy']]],
];

/** p: { path, title, description, image?, type?, date?, ld, body, scripts? } */
export function shell(p) {
  const url = SITE + p.path, img = SITE + (p.image || '/img/og.png');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<meta name="theme-color" content="#eeebe3">
<meta name="robots" content="max-image-preview:large, max-snippet:-1, max-video-preview:-1">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="canonical" href="${url}">
<link rel="alternate" type="application/rss+xml" title="Ownback guides" href="${SITE}/feed.xml">
<meta property="og:type" content="${p.type || 'website'}">
<meta property="og:site_name" content="Ownback">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:image" content="${img}">
${p.date ? `<meta property="article:modified_time" content="${p.date}">\n` : ''}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@ownbacktech">
<link rel="preload" href="/fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/source-sans-3.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/main.css">
<script type="application/ld+json">${ldJson({ '@context': 'https://schema.org', '@graph': p.ld })}</script>
<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments);};</script>
<script defer src="/_vercel/web-analytics/script.js"></script>
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body${p.cls ? ` class="${p.cls}"` : ''}>
<a class="skiplink" href="#main">Skip to content</a>
<header class="top">
  <div class="wrap">
    <a class="logo" href="/" aria-label="Ownback home">${MARK}Ownback</a>
    <nav aria-label="Main">${NAV.map(([h, t]) => `<a href="${h}"${p.path === h || p.path.startsWith(`${h}/`) ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
    <a class="btn btn-green" href="${APP}" data-launch>Launch app</a>
  </div>
</header>
<main id="main">
${p.body}
</main>
<footer class="foot">
  <div class="wrap">
    <div class="cols">${FOOT.map(([h, links]) => `<div><b>${h}</b>${links.map(([u, t]) => `<a href="${u}">${esc(t)}</a>`).join('')}</div>`).join('')}</div>
    <p>${DISCLAIMER}</p>
    <p>© 2026 Ownback. Company names, logos and tickers belong to their owners, who don’t endorse Ownback. Not related to OwnBackup.</p>
  </div>
</footer>
${(p.scripts || []).map((s) => `<script src="${s}" defer></script>`).join('\n')}
${(p.modules || []).map((s) => `<script type="module" src="${s}"></script>`).join('\n')}
</body>
</html>
`;
}

export const crumbs = (path, name, mid) => ({ '@type': 'BreadcrumbList', itemListElement: [['Ownback', `${SITE}/`], ...(mid ? [mid] : []), [name, SITE + path]].map(([n, item], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item })) });
export const faqLd = (path, faqs) => ({ '@type': 'FAQPage', '@id': `${SITE}${path}#faq`, mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
export const faqHtml = (faqs) => `<div class="faq">\n${faqs.map(([q, a]) => `  <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}\n</div>`;

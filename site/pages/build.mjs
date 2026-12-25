// Writes every page except /story, /admin and /v, plus sitemap.xml and feed.xml.
// Home, /stocks, /rewards, /about and /learn come from main.mjs; newer guides from guides.mjs; the rest are below.
// Output is plain static HTML in public/, committed like the rest of the site. Run: pnpm pages
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { grow, usd } from '../public/js/whatif-math.js';
import { SITE, APP, NOT_FOR, esc, ldJson, shell, crumbs, faqLd, faqHtml, data } from './layout.mjs';
import { home, stocks, rewards, about, learn } from './main.mjs';
import { guides, tokenized } from './guides.mjs';

const UPDATED = '2026-12-02';
const UPDATED_LABEL = '2 Dec 2026';
const pub = (p) => new URL(`../public/${p}`, import.meta.url);
const prices = JSON.parse(readFileSync(new URL('./prices.json', import.meta.url)));
const B = prices.brands;

// ---------- numbers the pages quote ----------
const story = grow(B.apple, 825, 2016);
const table = Object.entries(B)
  .map(([id, b]) => ({ id, b, r: grow(b, 500, 2016) }))
  .sort((x, y) => y.r.value - x.r.value);
const nike = table.find((t) => t.id === 'nike').r;
const defaults = { brand: 'apple', spend: 825, from: 2016 };
const def = grow(B.apple, defaults.spend, defaults.from), def5 = grow(B.apple, defaults.spend * 0.05, defaults.from);

// ---------- pages ----------
const pages = [
  tokenized, ...guides,
  {
    path: '/what-if', teaser: 'A calculator with real year-end prices, including the brand that lost money.', image: '/img/guides/what-if.jpg', alt: 'Three glass jars filling with gold coins on a wooden shelf', file: 'what-if.html', short: 'What if you’d bought the stock instead?',
    title: 'What if you’d bought the stock instead? A spending calculator',
    description: `What your spending on Apple, Amazon, Tesla, Netflix, Nike and more would be worth as stock today. Real year-end prices since 2014.`,
    kicker: 'Calculator', h1: 'What if you’d bought the stock instead?',
    lede: 'Pick a brand you pay every year. See what that money would be worth today if it had bought the company’s stock.',
    body: `
<form class="calc box" id="calc" aria-describedby="w-line">
  <label>I spend money on <select name="brand">${Object.entries(B).map(([id, b]) => `<option value="${id}"${id === defaults.brand ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
  <label>about <span class="cur">$<input name="spend" type="number" inputmode="numeric" min="0" max="10000000" step="25" value="${defaults.spend}"></span> a year</label>
  <label>since <select name="from">${Object.keys(B.apple.dec).map((y) => `<option${Number(y) === defaults.from ? ' selected' : ''}>${y}</option>`).join('')}</select></label>
  <div class="calc-out" aria-live="polite">
    <div><span class="eyebrow">You spent</span><b id="w-spent">${usd(def.spent)}</b></div>
    <div><span class="eyebrow">As <span id="w-ticker">AAPL</span> today</span><b id="w-worth" class="win">${usd(def.value)}</b></div>
    <div><span class="eyebrow">Multiple</span><b id="w-mult">${def.multiple.toFixed(1)}×</b></div>
  </div>
  <p id="w-line">${usd(defaults.spend)} a year on ${B.apple.spendOn}, ${2026 - defaults.from} years. Bought as AAPL instead, it would be worth ${usd(def.value)} at the ${prices.latestLabel} close.</p>
  <p id="w-five" class="muted">Just 5% of it, the Ownback default, is ${usd(def5.spent)} set aside, worth ${usd(def5.value)} today.</p>
  <a class="btn btn-ink" id="w-share" href="https://x.com/intent/post?url=${encodeURIComponent(`${SITE}/what-if`)}" target="_blank" rel="noopener">Share your number on X</a>
</form>
<script type="application/json" id="prices">${ldJson(prices)}</script>
<script type="module" src="/js/whatif.js"></script>

<h2>The number that started Ownback</h2>
<p>One of us added up ten years of Apple receipts: iPhones, a MacBook, AirPods. About <strong>${usd(story.spent)}</strong>. The same ${usd(825)} a year, put into Apple stock at each year-end from 2016 to 2025, would be worth about <strong>${usd(story.value)}</strong> at Apple’s ${prices.latestLabel} close. That’s ${story.multiple.toFixed(1)} times the money.</p>
<p>We bought everything Apple makes, and never a piece of Apple.</p>

<h2>$500 a year, 2016 to 2025, by brand</h2>
<p>The same habit, across eight brands people pay every year. ${usd(500)} a year for ten years is ${usd(5000)} spent.</p>
<div class="tablewrap"><table>
  <thead><tr><th>If you spent it on</th><th>Stock</th><th>Worth in ${prices.latestLabel}</th><th>Multiple</th></tr></thead>
  <tbody>${table.map(({ b, r }) => `<tr><td>${esc(b.spendOn)}</td><td>${b.ticker}</td><td>${usd(r.value)}</td><td>${r.multiple.toFixed(1)}×</td></tr>`).join('')}</tbody>
</table></div>

<h2>Not every brand wins</h2>
<p>Nike is the honest row. ${usd(5000)} of Nike stock bought the same way is worth about ${usd(nike.value)} today, a loss. One company can have a bad decade even while you keep buying its shoes.</p>
<p>That’s why Ownback spreads every purchase: 70% to the maker, 20% to the companies behind it (for an iPhone: TSMC, Qualcomm, Corning), and 10% to the raw materials inside, like gold. And it’s why nothing ever buys without your approval.</p>

<h2>How we worked it out</h2>
<ul>
  <li>One buy a year, at the last monthly close of each year, from the year you pick to 2025.</li>
  <li>Valued at the ${prices.latestLabel} monthly close. Prices are split-adjusted; dividends and fees are left out.</li>
  <li>Source: ${esc(prices.source)}</li>
</ul>`,
    faqs: [
      ['What if I had bought Apple stock instead of an iPhone?', `Spending ${usd(825)} a year on Apple from 2016 to 2025 adds up to ${usd(story.spent)}. The same money put into Apple stock at each year-end would be worth about ${usd(story.value)} at Apple’s ${prices.latestLabel} close, ${story.multiple.toFixed(1)} times the money spent.`],
      ['Which brand would have grown the most?', `Of the brands on this page, ${table[0].b.name} (${table[0].b.ticker}) grew the most: ${usd(500)} a year from 2016 to 2025 would be worth about ${usd(table[0].r.value)}. ${B.nike.name} lost money over the same years.`],
      ['Does the calculator include dividends?', 'No. It uses split-adjusted closing prices only, with no dividends and no fees, so dividend-paying companies like Coca-Cola and McDonald’s did a little better than shown.'],
      ['Can I do this with what I spend now?', 'Yes. Ownback puts a share of each purchase (5% by default, 2–10%) into USDC jars for the companies behind it. When a jar is full you approve the buy, and tokenized shares land in your own wallet.'],
    ],
  },
  {
    path: '/learn/what-is-a-stock-back-app', published: UPDATED, date: '2026-12-25', dateLabel: '25 Dec 2026', teaser: 'Three kinds of app that turn spending into stock, and how to pick one.', image: '/img/guides/what-is-a-stock-back-app.jpg', alt: 'A gold coin rising out of an open cardboard delivery box', file: 'learn/what-is-a-stock-back-app.html', short: 'What is a stock-back app?',
    title: 'What is a stock-back app? How stock back works, and the options',
    description: 'A stock-back app gives you a small slice of stock when you spend, instead of cash back or points. How it works, the three kinds, and how to pick one.',
    kicker: 'Guide', h1: 'What is a stock-back app?',
    lede: 'A stock-back app gives you a small slice of stock when you spend, instead of cash back or points. Buy a coffee, own a sliver of the coffee company.',
    body: `
<h2>How stock back works</h2>
<ol>
  <li><strong>You spend.</strong> On a linked card, or by adding a receipt.</li>
  <li><strong>A small share becomes stock.</strong> A percentage of what you paid is turned into a fraction of a share, usually in the company you paid.</li>
  <li><strong>You hold it.</strong> The shares sit in an account or a wallet, and rise or fall with the company.</li>
</ol>

<h2>The three kinds</h2>
<div class="tablewrap"><table>
  <thead><tr><th></th><th>Card rewards</th><th>Round-ups</th><th>Receipt-based (Ownback)</th></tr></thead>
  <tbody>
    <tr><td>Example</td><td>Stash Stock-Back</td><td>Acorns Round-Ups</td><td>Ownback</td></tr>
    <tr><td>Which purchases count</td><td>Ones made with their debit card</td><td>Ones made with a linked card</td><td>Any receipt, from any shop, in any currency</td></tr>
    <tr><td>What you get</td><td>Stock in the shop you paid, or a fund</td><td>A diversified fund portfolio</td><td>Shares in the maker, the companies behind it, and raw materials</td></tr>
    <tr><td>Whose money</td><td>A reward from the program</td><td>Your spare change</td><td>Your own money: 2–10% you choose</td></tr>
    <tr><td>Who decides each buy</td><td>Automatic</td><td>Automatic</td><td>You approve every buy</td></tr>
    <tr><td>Where it works</td><td>US residents</td><td>US residents</td><td>Outside ${NOT_FOR}</td></tr>
  </tbody>
</table></div>

<h2>What makes Ownback different</h2>
<p>Most stock-back stops at the shop’s logo. Ownback follows the product. An iPhone receipt fills jars for Apple, which made it, TSMC, which built the chip, and the gold inside. A private AI model reads the receipt and works out who’s behind each item.</p>
<p>The money is yours: a share of each purchase goes into jars, which are savings goals in USDC, one for each company. When a jar is ready you see the live price and every fee in dollars, and approve. The shares are tokenized stocks that land in your own wallet. <a href="/learn/whos-behind-your-iphone">See who’s behind an iPhone →</a></p>

<h2>Is stock back worth it?</h2>
<p>It depends on what you want from it. Cash back is a fixed amount you can spend. Stock can grow, and it can fall: <a href="/what-if">see what ten years of spending would be worth</a>, including the brand that lost money.</p>
<p>The bigger win is the habit. A little set aside every time you spend adds up without a separate decision to invest. Check two things before you pick an app: the monthly fee compared with what you’ll put in, and the fee on each buy. Ownback shows each buy’s fees in dollars and percent and caps them at a limit you set.</p>`,
    faqs: [
      ['What is a stock-back app?', 'A stock-back app turns a small part of what you spend into stock, instead of cash back or points. You end up owning small fractions of companies.'],
      ['Is stock back better than cash back?', 'Cash back is a fixed amount you can spend right away. Stock back can grow over time, and it can also lose value. Which is better depends on whether you’d rather spend the reward or keep it invested.'],
      ['Can I get stock back outside the US?', `Most card-based stock-back programs are only for US residents. Ownback works outside the US in many countries, using tokenized stocks held in your own wallet. It isn’t available to residents of ${NOT_FOR}.`],
      ['Does Ownback pay for the shares?', 'No. Ownback uses your own money: a share of each purchase that you choose (2–10%, 5% by default). There’s no subscription. Each buy has market and network fees, which you see before you approve.'],
    ],
  },
  {
    path: '/learn/whos-behind-your-iphone', published: UPDATED, date: '2026-12-25', dateLabel: '25 Dec 2026', teaser: 'The companies that build it, and which ones you can own.', image: '/img/guides/whos-behind-your-iphone.jpg', alt: 'An iPhone and AirPods case on a desk beside a cup of coffee at night', file: 'learn/whos-behind-your-iphone.html', short: 'Who’s behind your iPhone?',
    title: 'Who makes the iPhone? The companies that build it, part by part',
    description: 'Apple designs the iPhone. Foxconn and others assemble it, TSMC makes the chip and Corning makes the glass. Every main part, who makes it, and its stock.',
    kicker: 'Supply chain', h1: 'Who’s behind your iPhone?',
    lede: 'Apple designs the iPhone, but doesn’t build it. Foxconn and a few other companies assemble it, from a chip made by TSMC, glass by Corning, camera sensors by Sony and screens by Samsung and LG.',
    body: `
<h2>The companies inside</h2>
<div class="tablewrap"><table>
  <thead><tr><th>Part</th><th>Company</th><th>Stock</th></tr></thead>
  <tbody>
    <tr><td>Design, software, the brand</td><td>Apple</td><td>AAPL</td></tr>
    <tr><td>The main chip (A-series)</td><td>TSMC</td><td>TSM</td></tr>
    <tr><td>The cellular modem</td><td>Qualcomm, in most recent models; Apple has started using its own</td><td>QCOM</td></tr>
    <tr><td>The cover glass</td><td>Corning</td><td>GLW</td></tr>
    <tr><td>Camera sensors</td><td>Sony</td><td>SONY</td></tr>
    <tr><td>Display panels</td><td>Samsung Display, LG Display</td><td>Listed in Korea</td></tr>
    <tr><td>Assembly</td><td>Foxconn (Hon Hai)</td><td>Listed in Taiwan</td></tr>
  </tbody>
</table></div>
<p>Then there are the raw materials: gold and copper in the circuit boards and connectors, and lithium and cobalt in the battery.</p>
<p>Suppliers change between models, and Apple doesn’t publish who makes each part. This list covers recent models.</p>

<h2>How Ownback splits an iPhone receipt</h2>
<p>Say you buy a $955 iPhone. At the default 5%, $47.75 goes into jars:</p>
<div class="box splitrow">
  <div><b>$33.43</b><span>Apple · the maker · 70%</span></div>
  <div><b>$9.55</b><span>TSMC, Qualcomm, Corning · the companies behind it · 20%</span></div>
  <div><b>$4.77</b><span>Gold · the raw materials · 10%</span></div>
</div>
<p>A private AI model reads the receipt and works out who’s behind the product; three models must agree before a company makes the list. Only companies with a verified tokenized share get a jar. When a jar is full, you approve the buy and the shares land in your own wallet.</p>

<h2>Why it matters</h2>
<p>Your money already flows to all of these companies every time you upgrade. Owning a slice of them is a way to keep a little of that value. <a href="/what-if">See what a decade of Apple spending would be worth →</a></p>`,
    faqs: [
      ['Who makes the chip in the iPhone?', 'Apple designs the A-series chips, and TSMC (Taiwan Semiconductor Manufacturing Company) manufactures them.'],
      ['Who makes the iPhone’s glass?', 'Corning makes the cover glass, including the Ceramic Shield glass it developed with Apple.'],
      ['Who assembles iPhones?', 'Most iPhones are assembled by Foxconn (Hon Hai Precision Industry), with other assemblers making some models.'],
      ['Can I own shares in Apple’s suppliers?', 'Many of them are public companies, such as TSMC, Qualcomm, Corning and Sony. Ownback puts a share of each iPhone purchase into jars for the maker, the companies behind it and the raw materials, and buys tokenized shares when you approve.'],
    ],
  },
  {
    path: '/compare/ownback-vs-stash-stock-back', published: UPDATED, date: '2026-12-25', dateLabel: '25 Dec 2026', teaser: 'Card rewards in the US, or receipts anywhere else.', image: '/img/guides/ownback-vs-stash-stock-back.jpg', alt: 'A stack of delivery boxes being carried through a doorway', file: 'compare/ownback-vs-stash-stock-back.html', short: 'Ownback vs Stash Stock-Back',
    title: 'Ownback vs Stash Stock-Back: which works outside the US?',
    description: 'Stash Stock-Back gives US cardholders stock in the shops they pay. Ownback works from any receipt, follows the whole supply chain, and keeps shares in your own wallet. Side by side.',
    kicker: 'Compare', h1: 'Ownback vs Stash Stock-Back',
    lede: 'Both turn spending into stock. Stash rewards US cardholders with stock in the shop they paid. Ownback works from any receipt, follows the product to the companies behind it, and puts the shares in your own wallet.',
    body: `
<div class="tablewrap"><table>
  <thead><tr><th></th><th>Ownback</th><th>Stash Stock-Back</th></tr></thead>
  <tbody>
    <tr><td>Who can use it</td><td>Residents of most countries outside ${NOT_FOR}</td><td>US residents</td></tr>
    <tr><td>What you need</td><td>A Google sign-in; you hold USDC</td><td>A Stash plan, banking account and Stock-Back debit card</td></tr>
    <tr><td>Which purchases count</td><td>Any receipt, any shop, any currency</td><td>Qualifying purchases on the Stash card</td></tr>
    <tr><td>What you get</td><td>Tokenized shares in the maker, the companies behind it and raw materials</td><td>Stock in the shop you paid, or a fund if it isn’t public</td></tr>
    <tr><td>Whose money</td><td>Yours: 2–10% of each purchase, you choose</td><td>A reward Stash pays on your spending</td></tr>
    <tr><td>Who decides each buy</td><td>You approve every buy</td><td>Automatic</td></tr>
    <tr><td>Where the shares are</td><td>Your own wallet, onchain</td><td>Your Stash investment account</td></tr>
    <tr><td>Cost</td><td>No subscription; market, network and any Ownback fee shown before each buy</td><td>A monthly plan; see stash.com for current pricing</td></tr>
  </tbody>
</table></div>
<p class="fine">Stash details from Stash’s public pages as of ${UPDATED_LABEL}. Rates and plans change; check stash.com.</p>

<h2>When Stash is the better pick</h2>
<p>If you live in the US and want rewards paid on top of your spending, inside a US brokerage account, Stash is built for that. Ownback isn’t available to US residents.</p>

<h2>When Ownback fits</h2>
<ul>
  <li>You live outside the US, where card-based stock back mostly doesn’t exist.</li>
  <li>You want to own what’s <em>inside</em> what you buy: an iPhone becomes Apple, TSMC and gold. <a href="/learn/whos-behind-your-iphone">How that works →</a></li>
  <li>You want your shares in your own wallet, and to approve every buy.</li>
  <li>You shop everywhere, not on one card.</li>
</ul>`,
    faqs: [
      ['Is there a Stash Stock-Back alternative outside the US?', `Yes. Ownback does something similar outside the US, though not for residents of ${NOT_FOR}. It puts a share of each purchase into jars for the companies behind it and buys tokenized shares into your own wallet when you approve.`],
      ['What is the main difference between Ownback and Stash Stock-Back?', 'Stash pays US cardholders a reward in stock of the shop they paid. Ownback uses a share of your own money from any receipt, splits it across the maker, the companies behind it and raw materials, and asks you to approve each buy.'],
      ['Do I need a special card for Ownback?', 'No. You add receipts or order screenshots from any shop, in any currency.'],
    ],
  },
  {
    path: '/compare/ownback-vs-acorns', published: UPDATED, date: '2026-12-25', dateLabel: '25 Dec 2026', teaser: 'Spare change into a fund, or a share of each receipt into companies.', image: '/img/guides/ownback-vs-acorns.jpg', alt: 'Someone in bed at night reading a group chat on their phone', file: 'compare/ownback-vs-acorns.html', short: 'Ownback vs Acorns',
    title: 'Ownback vs Acorns: round-ups or owning the brands you buy',
    description: 'Acorns invests your spare change into a diversified portfolio for US users. Ownback turns a share of each receipt into shares of the companies behind what you bought. Side by side.',
    kicker: 'Compare', h1: 'Ownback vs Acorns',
    lede: 'Acorns rounds up your purchases and invests the spare change in a diversified portfolio. Ownback turns a share of each purchase into shares of the companies behind what you bought.',
    body: `
<div class="tablewrap"><table>
  <thead><tr><th></th><th>Ownback</th><th>Acorns</th></tr></thead>
  <tbody>
    <tr><td>Who can use it</td><td>Residents of most countries outside ${NOT_FOR}</td><td>US residents</td></tr>
    <tr><td>How money goes in</td><td>2–10% of each receipt, you choose</td><td>Round-Ups: spare change from linked-card purchases, plus deposits</td></tr>
    <tr><td>What it buys</td><td>Tokenized shares in the maker, the companies behind it and raw materials</td><td>A diversified portfolio of funds that Acorns manages</td></tr>
    <tr><td>Who decides each buy</td><td>You approve every buy</td><td>Automatic</td></tr>
    <tr><td>Where the investments are</td><td>Your own wallet, onchain</td><td>Your Acorns account</td></tr>
    <tr><td>Cost</td><td>No subscription; market, network and any Ownback fee shown before each buy</td><td>A monthly subscription; see acorns.com for current pricing</td></tr>
  </tbody>
</table></div>
<p class="fine">Acorns details from Acorns’ public pages as of ${UPDATED_LABEL}. Plans change; check acorns.com.</p>

<h2>When Acorns is the better pick</h2>
<p>If you’re in the US and want hands-off, diversified investing that runs on its own, Acorns does exactly that. Ownback isn’t available to US residents, and it buys individual companies, not a broad fund.</p>

<h2>When Ownback fits</h2>
<ul>
  <li>You live outside the US.</li>
  <li>You want to own the specific brands you already pay, and the companies behind them. <a href="/what-if">What would your brands be worth? →</a></li>
  <li>You want to see the price and fees and approve each buy yourself.</li>
  <li>You want the shares in your own wallet.</li>
</ul>`,
    faqs: [
      ['Is there an Acorns alternative outside the US?', `Ownback works in many countries outside the US, though not for residents of ${NOT_FOR}. Instead of rounding up spare change into a fund, it puts a share of each purchase into the companies behind what you bought, and buys when you approve.`],
      ['Is Ownback a round-up app?', 'No. Ownback sets aside a percentage of each purchase (5% by default), not spare change, and splits it across the maker, the companies behind the product and raw materials.'],
      ['Which is more diversified, Ownback or Acorns?', 'Acorns invests in a diversified fund portfolio. Ownback buys individual companies, spread across makers, suppliers and raw materials, so it’s less diversified.'],
    ],
  },
];

// ---------- template ----------
function render(p) {
  const url = SITE + p.path, date = p.date || UPDATED;
  const article = {
    '@type': 'Article', '@id': `${url}#article`, headline: p.h1, description: p.description, url, mainEntityOfPage: url,
    datePublished: p.published || date, dateModified: date, image: { '@type': 'ImageObject', url: SITE + (p.image || '/img/og.png'), width: 1200 }, inLanguage: 'en',
    author: { '@type': 'Organization', '@id': `${SITE}/#org`, name: 'Ownback', url: `${SITE}/about` }, publisher: { '@id': `${SITE}/#org` },
    ...(p.sources ? { citation: p.sources.map(([, u]) => u) } : {}),
  };
  const next = (p.next || ['/learn/tokenized-stocks', '/stocks']).filter((x) => x !== p.path)
    .map((x) => `<a href="${x}">${esc(x === '/stocks' ? 'the tokens you can trade' : pages.find((g) => g.path === x).short)}</a>`).join(', or ');
  return shell({
    ...p, title: `${p.title} · Ownback`, type: 'article', date,
    ld: [article, crumbs(p.path, p.short, ['Learn', `${SITE}/learn`]), faqLd(p.path, p.faqs)],
    body: `
<article class="doc">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/learn">Learn</a> / <span>${esc(p.short)}</span></nav>
  <h1>${esc(p.h1)}</h1>
  <p class="lede">${esc(p.lede)}</p>
  <p class="meta">By <a href="/about">Ownback</a>. Updated <time datetime="${date}">${p.dateLabel || UPDATED_LABEL}</time>.</p>
  ${p.image ? `<img class="cover" src="${p.image}" alt="${esc(p.alt)}" width="1200" height="675" fetchpriority="high">` : ''}
${p.body}
  <h2 id="faq">Questions</h2>
  ${faqHtml(p.faqs)}
  ${p.sources ? `<h2>Sources</h2>\n  <p class="sources">Checked ${p.dateLabel || UPDATED_LABEL}.</p>\n  <ul class="sources">${p.sources.map(([n, u]) => `<li><a href="${u}">${esc(n)}</a></li>`).join('')}</ul>` : ''}
  <p class="next">Read next: ${next}.</p>
  <aside class="cta">
    <b>Start small, and see every fee first</b>
    <span>Not available to residents of ${NOT_FOR}. You can lose money.</span>
    <a class="btn btn-gold" href="${APP}" data-launch>Open the app</a>
  </aside>
</article>`,
  });
}

// ---------- write ----------
const main = [home, stocks, rewards, learn(pages), about];
const write = (file, html) => { const out = pub(file); mkdirSync(dirname(out.pathname), { recursive: true }); writeFileSync(out, html); };
for (const p of main) write(p.file, shell(p));
for (const p of pages) write(p.file, render(p));

const newest = [data.checkedAt.slice(0, 10), ...pages.map((p) => p.date || UPDATED)].sort().at(-1);
const urls = [...main, { path: '/story' }, ...pages.map((p) => ({ ...p, date: p.date || UPDATED }))];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((p) => `  <url><loc>${SITE}${p.path}</loc><lastmod>${p.date || newest}</lastmod></url>`).join('\n')}
</urlset>
`);

// RSS: Google uses a site's feed for the Follow button in Discover and Chrome. Newest first.
const xml = (s) => esc(s).replace(/>/g, '&gt;');
const out = (p) => p.published || p.date || UPDATED;
const byDate = [...pages].sort((a, b) => out(b).localeCompare(out(a)));
write('feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
  <title>Ownback guides</title>
  <link>${SITE}/</link>
  <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
  <description>Plain guides to tokenized stocks, gold, index funds and the companies behind what you buy.</description>
  <language>en</language>
${byDate.map((p) => `  <item>
    <title>${xml(p.h1)}</title>
    <link>${SITE}${p.path}</link>
    <guid>${SITE}${p.path}</guid>
    <pubDate>${new Date(`${p.published || p.date || UPDATED}T09:00:00Z`).toUTCString()}</pubDate>
    <description>${xml(p.description)}</description>
    <media:content url="${SITE}${p.image || '/img/og.png'}" medium="image" width="1200"/>
  </item>`).join('\n')}
</channel>
</rss>
`);

console.log(`wrote ${main.length + pages.length} pages, sitemap.xml and feed.xml`);

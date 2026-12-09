// Writes the guide pages (what-if, learn/*, compare/*), the guides list on the landing, and sitemap.xml.
// Output is plain static HTML in public/, committed like the rest of the site. Run: pnpm pages
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { grow, usd } from '../public/js/whatif-math.js';

const SITE = 'https://www.ownback.tech';
const APP = 'https://app.ownback.tech';
const UPDATED = '2026-12-02';
const UPDATED_LABEL = '2 Dec 2026';
const pub = (p) => new URL(`../public/${p}`, import.meta.url);
const prices = JSON.parse(readFileSync(new URL('./prices.json', import.meta.url)));
const B = prices.brands;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const ldJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

// ---------- numbers the pages quote ----------
const story = grow(B.apple, 825, 2016);
const table = Object.entries(B)
  .map(([id, b]) => ({ id, b, r: grow(b, 500, 2016) }))
  .sort((x, y) => y.r.value - x.r.value);
const nike = table.find((t) => t.id === 'nike').r;
const defaults = { brand: 'apple', spend: 825, from: 2016 };
const def = grow(B.apple, defaults.spend, defaults.from), def5 = grow(B.apple, defaults.spend * 0.05, defaults.from);

const DISCLAIMER = 'Not financial advice. Past performance does not predict future returns. Tokenized stocks carry market risk and aren’t offered to US persons.';

// ---------- pages ----------
const pages = [
  {
    path: '/what-if', image: '/img/guides/what-if.jpg', alt: 'Three glass jars filling with gold coins on a wooden shelf', file: 'what-if.html', short: 'What if you’d bought the stock instead?',
    title: 'What if you’d bought the stock instead? Spending vs investing calculator',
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
    path: '/learn/what-is-a-stock-back-app', image: '/img/guides/what-is-a-stock-back-app.jpg', alt: 'A gold coin rising out of an open cardboard delivery box', file: 'learn/what-is-a-stock-back-app.html', short: 'What is a stock-back app?',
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
    <tr><td>Where it works</td><td>US residents</td><td>US residents</td><td>Online, anywhere except for US persons</td></tr>
  </tbody>
</table></div>

<h2>What makes Ownback different</h2>
<p>Most stock-back stops at the shop’s logo. Ownback follows the product. An iPhone receipt fills jars for Apple, which made it, TSMC, which built the chip, and the gold inside. A private AI model reads the receipt and works out who’s behind each item.</p>
<p>The money is yours: a share of each purchase goes into USDC jars on Arc, a public blockchain. When a jar is full you see the live price and every fee in dollars, and approve. The shares are tokenized stocks that land in your own wallet. <a href="/learn/whos-behind-your-iphone">See who’s behind an iPhone →</a></p>

<h2>Is stock back worth it?</h2>
<p>It depends on what you want from it. Cash back is a fixed amount you can spend. Stock can grow, and it can fall: <a href="/what-if">see what ten years of spending would be worth</a>, including the brand that lost money.</p>
<p>The bigger win is the habit. A little set aside every time you spend adds up without a separate decision to invest. Check two things before you pick an app: the monthly fee compared with what you’ll put in, and the fee on each buy. Ownback shows each buy’s fees in dollars and percent and caps them at a limit you set.</p>`,
    faqs: [
      ['What is a stock-back app?', 'A stock-back app turns a small part of what you spend into stock, instead of cash back or points. You end up owning small fractions of companies.'],
      ['Is stock back better than cash back?', 'Cash back is a fixed amount you can spend right away. Stock back can grow over time, and it can also lose value. Which is better depends on whether you’d rather spend the reward or keep it invested.'],
      ['Can I get stock back outside the US?', 'Most card-based stock-back programs are only for US residents. Ownback works online anywhere except for US persons, using tokenized stocks held in your own wallet.'],
      ['Does Ownback pay for the shares?', 'No. Ownback uses your own money: a share of each purchase that you choose (2–10%, 5% by default). Ownback is free for the first 1,000 people; each buy still has market and network fees, which you see before you approve.'],
    ],
  },
  {
    path: '/learn/tokenized-stocks', image: '/img/guides/tokenized-stocks.jpg', alt: 'A hand tapping a phone on a sunlit wooden table beside a coffee mug', file: 'learn/tokenized-stocks.html', short: 'What is a tokenized stock?',
    title: 'What is a tokenized stock? xStocks, AAPLx and how they work',
    description: 'A tokenized stock is a token on a blockchain that tracks a real share, backed by shares a custodian holds. How they work, what you get, the risks, and who can’t buy them.',
    kicker: 'Guide', h1: 'What is a tokenized stock?',
    lede: 'A tokenized stock is a token on a blockchain that tracks the price of a real share. The issuer holds the real shares with a custodian and issues one token for each share it holds.',
    body: `
<h2>How they work</h2>
<ol>
  <li><strong>An issuer buys real shares</strong>, say Apple, and holds them with a regulated custodian.</li>
  <li><strong>It issues tokens</strong> on a blockchain, backed one to one by those shares. The token’s price follows the share’s price.</li>
  <li><strong>You buy and hold the token</strong> in a crypto wallet. It can be traded on exchanges and swapped in seconds, in fractions as small as you like.</li>
</ol>
<p>The best-known family is <strong>xStocks</strong>, whose tickers end in x: AAPLx for Apple, NVDAx for Nvidia, TSLAx for Tesla. They live on Solana and other chains and trade on exchanges like Jupiter.</p>

<h2>What you get, and what you don’t</h2>
<ul>
  <li><strong>You get price exposure</strong> to the company, in your own wallet, with fractions and fast settlement.</li>
  <li><strong>You usually don’t get</strong> voting rights. You hold a claim through the issuer, not a share registered in your name.</li>
  <li><strong>Dividends</strong> are handled by the issuer, under its own terms. Check them for each token.</li>
</ul>

<h2>The risks</h2>
<ul>
  <li><strong>Market risk:</strong> the share price can fall.</li>
  <li><strong>Issuer and custodian risk:</strong> the token is only as good as the shares behind it and the firms holding them.</li>
  <li><strong>Price gaps:</strong> tokens can trade when the stock market is closed, when prices can drift from the last close and liquidity is thinner.</li>
  <li><strong>Rules:</strong> tokenized stocks aren’t offered to US persons and may be restricted in other countries.</li>
</ul>

<h2>How Ownback uses them</h2>
<p>When a jar is full and you approve, Ownback moves your USDC to your own Solana account and swaps it for the tokenized share through Jupiter, into your own wallet. Before you sign you see the live price, the most the price can slip, and every fee in dollars. Ownback only uses a token’s address when three independent sources agree on it.</p>
<p><a href="/learn/what-is-a-stock-back-app">What is a stock-back app? →</a></p>`,
    faqs: [
      ['Are tokenized stocks real stocks?', 'They are tokens that track a real stock and are backed by shares an issuer holds with a custodian. You get the price exposure, but usually not voting rights, and you rely on the issuer and custodian.'],
      ['Can I buy tokenized Apple stock?', 'Yes, where it’s allowed. Apple’s xStock is AAPLx, on Solana and other chains. It isn’t offered to US persons.'],
      ['Do tokenized stocks pay dividends?', 'It depends on the issuer. Each issuer sets how dividends are passed on, so check the terms of the specific token.'],
      ['Can tokenized stocks trade 24/7?', 'The tokens can trade on blockchain exchanges at any hour, but the real stock market has hours. Outside them, prices can drift and liquidity is thinner.'],
    ],
  },
  {
    path: '/learn/whos-behind-your-iphone', image: '/img/guides/whos-behind-your-iphone.jpg', alt: 'An iPhone and AirPods case on a desk beside a cup of coffee at night', file: 'learn/whos-behind-your-iphone.html', short: 'Who’s behind your iPhone?',
    title: 'Who makes the iPhone? The companies behind your iPhone you can own',
    description: 'Apple designs it, TSMC makes the chip, Corning makes the glass, Qualcomm made the modem, and there’s gold inside. The companies behind an iPhone, and how to own a piece.',
    kicker: 'Supply chain', h1: 'Who’s behind your iPhone?',
    lede: 'Apple designs it. Dozens of other companies build the parts, and some of them are public companies you can own a piece of.',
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
    path: '/compare/ownback-vs-stash-stock-back', image: '/img/guides/ownback-vs-stash-stock-back.jpg', alt: 'A stack of delivery boxes being carried through a doorway', file: 'compare/ownback-vs-stash-stock-back.html', short: 'Ownback vs Stash Stock-Back',
    title: 'Ownback vs Stash Stock-Back: a stock-back alternative that works outside the US',
    description: 'Stash Stock-Back gives US cardholders stock in the shops they pay. Ownback works from any receipt, follows the whole supply chain, and keeps shares in your own wallet. Side by side.',
    kicker: 'Compare', h1: 'Ownback vs Stash Stock-Back',
    lede: 'Both turn spending into stock. Stash rewards US cardholders with stock in the shop they paid. Ownback works from any receipt, follows the product to the companies behind it, and puts the shares in your own wallet.',
    body: `
<div class="tablewrap"><table>
  <thead><tr><th></th><th>Ownback</th><th>Stash Stock-Back</th></tr></thead>
  <tbody>
    <tr><td>Who can use it</td><td>Anyone online, except US persons</td><td>US residents</td></tr>
    <tr><td>What you need</td><td>A Google sign-in; you hold USDC</td><td>A Stash plan, banking account and Stock-Back debit card</td></tr>
    <tr><td>Which purchases count</td><td>Any receipt, any shop, any currency</td><td>Qualifying purchases on the Stash card</td></tr>
    <tr><td>What you get</td><td>Tokenized shares in the maker, the companies behind it and raw materials</td><td>Stock in the shop you paid, or a fund if it isn’t public</td></tr>
    <tr><td>Whose money</td><td>Yours: 2–10% of each purchase, you choose</td><td>A reward Stash pays on your spending</td></tr>
    <tr><td>Who decides each buy</td><td>You approve every buy</td><td>Automatic</td></tr>
    <tr><td>Where the shares are</td><td>Your own wallet, onchain</td><td>Your Stash investment account</td></tr>
    <tr><td>Cost</td><td>Free for the first 1,000 people; market and network fees shown before each buy</td><td>A monthly plan; see stash.com for current pricing</td></tr>
  </tbody>
</table></div>
<p class="fine">Stash details from Stash’s public pages as of ${UPDATED_LABEL}. Rates and plans change; check stash.com.</p>

<h2>When Stash is the better pick</h2>
<p>If you live in the US and want rewards paid on top of your spending, inside a US brokerage account, Stash is built for that. Ownback isn’t available to US persons.</p>

<h2>When Ownback fits</h2>
<ul>
  <li>You live outside the US, where card-based stock back mostly doesn’t exist.</li>
  <li>You want to own what’s <em>inside</em> what you buy: an iPhone becomes Apple, TSMC and gold. <a href="/learn/whos-behind-your-iphone">How that works →</a></li>
  <li>You want your shares in your own wallet, and to approve every buy.</li>
  <li>You shop everywhere, not on one card.</li>
</ul>`,
    faqs: [
      ['Is there a Stash Stock-Back alternative outside the US?', 'Yes. Ownback works online anywhere except for US persons. It puts a share of each purchase into jars for the companies behind it and buys tokenized shares into your own wallet when you approve.'],
      ['What is the main difference between Ownback and Stash Stock-Back?', 'Stash pays US cardholders a reward in stock of the shop they paid. Ownback uses a share of your own money from any receipt, splits it across the maker, the companies behind it and raw materials, and asks you to approve each buy.'],
      ['Do I need a special card for Ownback?', 'No. You add receipts or order screenshots from any shop, in any currency.'],
    ],
  },
  {
    path: '/compare/ownback-vs-acorns', image: '/img/guides/ownback-vs-acorns.jpg', alt: 'Someone in bed at night reading a group chat on their phone', file: 'compare/ownback-vs-acorns.html', short: 'Ownback vs Acorns',
    title: 'Ownback vs Acorns: round-ups or owning the brands you buy',
    description: 'Acorns invests your spare change into a diversified portfolio for US users. Ownback turns a share of each receipt into shares of the companies behind what you bought. Side by side.',
    kicker: 'Compare', h1: 'Ownback vs Acorns',
    lede: 'Acorns rounds up your purchases and invests the spare change in a diversified portfolio. Ownback turns a share of each purchase into shares of the companies behind what you bought.',
    body: `
<div class="tablewrap"><table>
  <thead><tr><th></th><th>Ownback</th><th>Acorns</th></tr></thead>
  <tbody>
    <tr><td>Who can use it</td><td>Anyone online, except US persons</td><td>US residents</td></tr>
    <tr><td>How money goes in</td><td>2–10% of each receipt, you choose</td><td>Round-Ups: spare change from linked-card purchases, plus deposits</td></tr>
    <tr><td>What it buys</td><td>Tokenized shares in the maker, the companies behind it and raw materials</td><td>A diversified portfolio of funds that Acorns manages</td></tr>
    <tr><td>Who decides each buy</td><td>You approve every buy</td><td>Automatic</td></tr>
    <tr><td>Where the investments are</td><td>Your own wallet, onchain</td><td>Your Acorns account</td></tr>
    <tr><td>Cost</td><td>Free for the first 1,000 people; market and network fees shown before each buy</td><td>A monthly subscription; see acorns.com for current pricing</td></tr>
  </tbody>
</table></div>
<p class="fine">Acorns details from Acorns’ public pages as of ${UPDATED_LABEL}. Plans change; check acorns.com.</p>

<h2>When Acorns is the better pick</h2>
<p>If you’re in the US and want hands-off, diversified investing that runs on its own, Acorns does exactly that. Ownback isn’t available to US persons, and it buys individual companies, not a broad fund.</p>

<h2>When Ownback fits</h2>
<ul>
  <li>You live outside the US.</li>
  <li>You want to own the specific brands you already pay, and the companies behind them. <a href="/what-if">What would your brands be worth? →</a></li>
  <li>You want to see the price and fees and approve each buy yourself.</li>
  <li>You want the shares in your own wallet.</li>
</ul>`,
    faqs: [
      ['Is there an Acorns alternative outside the US?', 'Ownback works online anywhere except for US persons. Instead of rounding up spare change into a fund, it puts a share of each purchase into the companies behind what you bought, and buys when you approve.'],
      ['Is Ownback a round-up app?', 'No. Ownback sets aside a percentage of each purchase (5% by default), not spare change, and splits it across the maker, the companies behind the product and raw materials.'],
      ['Which is more diversified, Ownback or Acorns?', 'Acorns invests in a diversified fund portfolio. Ownback buys individual companies, spread across makers, suppliers and raw materials, so it’s less diversified.'],
    ],
  },
];

// ---------- template ----------
const LOGO = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 8a24 24 0 1 0 24 24H32z" fill="#4CC38A"/><path d="M37 3a24 24 0 0 1 24 24H37z" fill="#E9B949"/></svg>';

function render(p) {
  const url = SITE + p.path;
  // Discover: each page may carry its own date and a clean 1200px+ wide image (no text baked in).
  const date = p.date || UPDATED, img = SITE + (p.image || '/img/og.png');
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Article', '@id': `${url}#article`, headline: p.h1, description: p.description, url, mainEntityOfPage: url,
        datePublished: date, dateModified: date, image: { '@type': 'ImageObject', url: img, width: 1200 }, inLanguage: 'en',
        author: { '@id': `${SITE}/#org` }, publisher: { '@id': `${SITE}/#org` } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Ownback', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: p.short, item: url }] },
      { '@type': 'FAQPage', '@id': `${url}#faq`, mainEntity: p.faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    ],
  };
  const more = pages.filter((o) => o !== p).map((o) => `<li><a href="${o.path}">${esc(o.short)}</a></li>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(p.title)} · Ownback</title>
<meta name="description" content="${esc(p.description)}">
<meta name="theme-color" content="#eeebe3">
<meta name="robots" content="max-image-preview:large, max-snippet:-1, max-video-preview:-1">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="canonical" href="${url}">
<link rel="alternate" type="application/rss+xml" title="Ownback guides" href="${SITE}/feed.xml">
<meta property="og:type" content="article">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:image" content="${img}">
<meta property="article:published_time" content="${date}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@ownbacktech">
<link rel="preload" href="/fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/source-sans-3.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/site.css">
<script type="application/ld+json">${ldJson(ld)}</script>
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
<header class="nav">
  <a class="logo" href="/" aria-label="Ownback home">${LOGO}Ownback</a>
  <div class="right"><a class="btn btn-ink" href="${APP}">Launch app</a></div>
</header>
<main class="page">
<article class="doc">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Ownback</a> / <span>${esc(p.short)}</span></nav>
  <span class="eyebrow">${esc(p.kicker)}</span>
  <h1>${esc(p.h1)}</h1>
  <p class="lede">${esc(p.lede)}</p>
  ${p.image ? `<img class="cover" src="${p.image}" alt="${esc(p.alt)}" width="1200" height="675" fetchpriority="high">` : ''}
  <p class="meta">Updated <time datetime="${date}">${p.dateLabel || UPDATED_LABEL}</time></p>
${p.body}
  <h2>Questions</h2>
  <div class="faq">
${p.faqs.map(([q, a]) => `    <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
  </div>
  <aside class="cta">
    <b>Own a piece of what you buy.</b>
    <span>A small share of every purchase goes into the companies behind it. You approve every buy. Free for the first 1,000 people.</span>
    <a class="btn btn-gold" href="${APP}">Launch the app</a>
  </aside>
  <section class="more" aria-labelledby="moreh"><h2 id="moreh">Keep reading</h2><ul>${more}</ul></section>
  <p class="fine">${DISCLAIMER}</p>
</article>
</main>
<footer><div class="wrap"><span>© 2026 Ownback · Built in 36 hours at ETHGlobal · Arc · 0G · Arkiv</span><span>Not investment advice.</span></div></footer>
</body>
</html>
`;
}

// ---------- write ----------
for (const p of pages) {
  const out = pub(p.file);
  mkdirSync(dirname(out.pathname), { recursive: true });
  writeFileSync(out, render(p));
}

// The landing's guides list, between markers, so it never drifts from the pages.
const indexUrl = pub('index.html');
const index = readFileSync(indexUrl, 'utf8');
const list = pages.map((p) => `<li><a href="${p.path}"><b>${esc(p.short)}</b><span>${esc(p.description.split('. ')[0].replace(/\.$/, ''))}.</span></a></li>`).join('\n      ');
const marked = /(<!-- guides:start -->)[\s\S]*?(<!-- guides:end -->)/;
if (!marked.test(index)) throw new Error('index.html is missing the guides markers');
writeFileSync(indexUrl, index.replace(marked, `$1\n      ${list}\n      $2`));

writeFileSync(pub('sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}/</loc><lastmod>${UPDATED}</lastmod></url>
${pages.map((p) => `  <url><loc>${SITE}${p.path}</loc><lastmod>${p.date || UPDATED}</lastmod></url>`).join('\n')}
</urlset>
`);

// RSS: Google uses a site's feed for the Follow button in Discover and Chrome. Newest first.
const xml = (s) => esc(s).replace(/>/g, '&gt;');
const byDate = [...pages].sort((a, b) => (b.date || UPDATED).localeCompare(a.date || UPDATED));
writeFileSync(pub('feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
  <title>Ownback guides</title>
  <link>${SITE}/</link>
  <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
  <description>Own what you buy: guides on spending, stocks and the companies behind your purchases.</description>
  <language>en</language>
${byDate.map((p) => `  <item>
    <title>${xml(p.h1)}</title>
    <link>${SITE}${p.path}</link>
    <guid>${SITE}${p.path}</guid>
    <pubDate>${new Date(`${p.date || UPDATED}T09:00:00Z`).toUTCString()}</pubDate>
    <description>${xml(p.description)}</description>
    <media:content url="${SITE}${p.image || '/img/og.png'}" medium="image" width="1200"/>
  </item>`).join('\n')}
</channel>
</rss>
`);

console.log(`wrote ${pages.length} pages, the landing guides list sitemap.xml and feed.xml`);

// Home, /stocks, /rewards, /about and the /learn hub. Guides live in guides.mjs and build.mjs.
import { readFileSync } from 'node:fs';
import { grow, usd } from '../public/js/whatif-math.js';
import { sprite, good } from './goods.mjs';
import { SITE, APP, MARK, NOT_FOR, data, ldJson, asset, tiers, checkedLabel, pricedLabel, price, pct, gap, cost, costUsd, pool, maxGap, esc, crumbs, faqLd, faqHtml } from './layout.mjs';

const ORG = {
  '@type': 'Organization', '@id': `${SITE}/#org`, name: 'Ownback', url: `${SITE}/`, logo: 'https://app.ownback.tech/brand/ownback-mark-1024.png', slogan: 'Own what you buy', email: 'contact@ownback.tech',
  description: 'Ownback is an app for people outside the US to buy tokenized stocks, index funds and gold into their own wallet, directly or by saving a share of each purchase.',
  disambiguatingDescription: 'Ownback is a consumer app for owning shares in what you buy. Not related to OwnBackup.',
  sameAs: ['https://x.com/ownbacktech', 'https://www.youtube.com/@ownbacktech', 'https://github.com/t-phoenix/Ownback', 'https://www.producthunt.com/posts/ownback'],
};
const dir = (n) => (n == null ? '' : n < 0 ? ' down' : ' up');
const LIVE_NOTE = `<span data-px-note>Prices from ${pricedLabel}.</span>`;

const row = (a) => `<tr>
      <th scope="row"><b>${esc(a.name)}</b><span>${esc(a.symbol)}${a.issuer === 'xStocks' ? '' : ` · ${esc(a.issuer)}`}</span></th>
      <td data-px="${esc(a.symbol)}"><b>${price(a.price)}</b><span class="chg${dir(a.change)}">${pct(a.change)}</span></td>
      <td class="opt" data-gap="${esc(a.symbol)}">${pct(gap(a))}</td>
      <td><b>${costUsd(a.costBps)}</b><span>${cost(a.costBps)}</span></td>
      <td class="opt">${pool(a.poolUsd)}</td>
    </tr>`;
const table = (list, caption) => `<div class="tablewrap" tabindex="0" role="region" aria-label="${esc(caption)}"><table class="board">
  <caption class="sr">${esc(caption)}</caption>
  <thead><tr><th scope="col">Asset</th><th scope="col">Price · 24h</th><th scope="col" class="opt">vs real share</th><th scope="col">Cost to buy $50</th><th scope="col" class="opt">Pool size</th></tr></thead>
  <tbody>
    ${list.map(row).join('\n    ')}
  </tbody>
</table></div>`;

const FEATURED = ['SPYx', 'NVDAx', 'AAPLx', 'TSLAx', 'GLDx', 'AMZNx'].map((s) => asset[s]).filter(Boolean);
const phone = (f, alt) => `<img class="phone" src="/img/app/${f}.webp" alt="${esc(alt)}" width="736" height="1644" loading="lazy">`;

// ---------- home ----------
const prices = JSON.parse(readFileSync(new URL('./prices.json', import.meta.url)));
const story = grow(prices.brands.apple, 825, 2016);
// What a visitor can print on the receipt. Each maker's token is on the tradable list in lib/assets.json; shelf prices are examples.
const ITEMS = [
  ['Big Mac meal', 12.4, 'MCDx', 'burger'], ['iPhone', 799, 'AAPLx', 'phone'], ['YouTube Premium', 13.99, 'GOOGLx', 'tv'], ['Amazon order', 49.99, 'AMZNx', 'box'],
  ['Lay’s', 4.5, 'PEPx', 'crisps'], ['Coca-Cola', 9.5, 'KOx', 'cans'], ['Xbox game', 69.99, 'MSFTx', 'pad'], ['Head & Shoulders', 8.99, 'PGx', 'shampoo'],
  ['Tesla charging', 18.2, 'TSLAx', 'charger'], ['Graphics card', 599, 'NVDAx', 'gpu'], ['Walmart shop', 84.3, 'WMTx', 'basket'], ['Duracell', 11.99, 'BRK.Bx', 'battery'],
  ['Esso fuel', 62, 'XOMx', 'fuel'], ['Ray-Ban Meta', 299, 'METAx', 'glasses'], ['Gold ring', 420, 'GLDx', 'ring'],
].map(([name, usd, symbol, icon]) => ({ name, usd, symbol, icon, maker: asset[symbol].name, price: asset[symbol].price, costBps: asset[symbol].costBps }));
const STARTERS = [1, 3, 5];

const STEPS = [
  ['Add a purchase', 'Snap the receipt or an order screenshot, from any shop, in any currency.'],
  ['Save a share', '2–10% of it (5% by default) goes into USDC jars, split between the maker, the companies behind it and the raw materials.'],
  ['Approve the buy', 'When a jar is ready, you see the live price and every fee. Nothing buys until you tap.'],
  ['Own it', 'Tokenized shares land in your own wallet, with a public proof of every step.'],
];
const step = (i, cap, tag, visual = '') => `<div class="beat b${i + 1}">
      ${visual}
      <div class="say"><h3 class="cap">${cap}<i>${tag}</i></h3><p><b>${String(i + 1).padStart(2, '0')} ${STEPS[i][0]}.</b> ${STEPS[i][1]}</p></div>
    </div>`;

const RAILS = [
  ['arc.svg', 'Arc', 'Where your jars live, in a smart contract'],
  ['usdc.svg', 'USDC', 'The digital dollar your savings sit in'],
  ['solana.svg', 'Solana', 'Where your tokens land, in your own wallet'],
  ['xstocks.svg', 'xStocks', 'Issues the tokens that track each share'],
  ['jupiter.svg', 'Jupiter', 'Finds the price for each buy and sell'],
  ['privy.png', 'Privy', 'Turns a Google sign-in into your wallet'],
  ['0g.svg', '0G', 'Runs the AI that reads your receipt'],
  ['arkiv.svg', 'Arkiv', 'Public record of who makes what (testnet)'],
];
const STACK = [
  ['ethereum.svg', 'EVM', 'The standard Arc runs on'],
  ['solidity.svg', 'Solidity', 'The vault contract'],
  ['typescript.svg', 'TypeScript', 'App, server and scripts'],
  ['react.svg', 'React', 'Every screen'],
  ['next.svg', 'Next.js', 'The web app'],
  ['node.svg', 'Node.js', 'The server'],
  ['postgresql.svg', 'Postgres', 'Your account’s records'],
];
const bill = (title, rows) => `<div class="bill"><h3>${title}</h3><ul>${rows.map(([f, n, what]) => `<li><img src="/img/logos/${f}" alt="" width="28" height="28" loading="lazy"><b>${n}</b><span>${what}</span></li>`).join('')}</ul></div>`;

const homeFaqs = [
  ['Is this real money?', 'Yes. The app runs on mainnet. You hold USDC, a digital dollar, and the shares you buy are tokenized and go to your own wallet.'],
  ['Does Ownback buy anything on its own?', 'No. Every buy needs your approval. You see the live price, the quantity and the fees in dollars before you sign.'],
  ['Do I own real shares?', 'You own a token that tracks the share. The issuer holds one real share for every token, but you aren’t a registered shareholder and you can’t vote. Dividends are reinvested, so your balance grows instead of cash arriving.'],
  ['How little can I start with?', 'The smallest buy is $0.10 and the smallest deposit is $1. Fees take a bigger share of very small buys, so check the percentage before you approve.'],
  ['What does it cost?', 'There’s no subscription. Each buy has a trading cost and a network fee, both shown in dollars and percent before you approve. If the total is over your limit (5% unless you change it), the buy doesn’t happen.'],
  ['Do I need crypto to start?', 'You sign in with Google. You only ever hold USDC; network fees are shown in dollars and capped by your own limit. Our beginner guide explains the rest in plain words.'],
  ['Who can’t use Ownback?', `Residents of ${NOT_FOR}, because the tokens aren’t offered there. Other countries have their own rules on foreign shares and crypto, so check yours before you start.`],
];
// The opened phone, back to front: image, where it rests when open (x, y, w, h), where it sits when the phone is closed (x, y).
const RIG = [2322, 1325], share = (v, of) => `${(v / of * 100).toFixed(3)}%`;
const LAYERS = [['back', 1880, 13, 442, 1310, 40, 13], ['body', 1290, 0, 485, 1325, 0, 0], ['battery', 760, 80, 424, 1231, 15, 60], ['display', 150, 17, 506, 1307, 3, 10], ['glass', 0, 16, 442, 1308, 2, 9]];
// Company, what it does in this phone, the spot it points to, label above or below, text left or right of its line, token.
const MAKERS = [
  ['Corning', 'Ceramic Shield', 70, 120, 'up', 'r', 'GLWx'], ['Apple', 'Designs the phone', 225, 1246, 'down', 'r', 'AAPLx'], ['Gold', 'Contacts, connectors', 1054, 108, 'up', 'l', 'GLDx'],
  ['TSMC', 'Builds the A15 chip', 1588, 480, 'up', 'l', 'TSMx'], ['SK hynix', 'Memory', 1640, 500, 'up', 'r', 'SKHYx'], ['Qualcomm', '5G modem', 1655, 735, 'down', 'l', 'QCOMx'], ['Broadcom', 'Wireless charging', 2165, 800, 'down', 'l', 'AVGOx'],
];
const HABITS = [['takeaway', 160], ['coffee', 90], ['subscriptions', 45], ['gadget', 80]];
// Everything the race can compare is on the tradable list, so a visitor can look it up on /stocks.
const RACERS = [['SPYx', 'pie'], ['QQQx', 'bars'], ['GLDx', 'ring'], ['NVDAx', 'gpu'], ['AAPLx', 'phone'], ['MSFTx', 'pad'], ['GOOGLx', 'tv'], ['AMZNx', 'box'], ['METAx', 'glasses'], ['TSLAx', 'charger'], ['AMDx', 'chip'], ['KOx', 'cans'], ['PEPx', 'crisps'], ['MCDx', 'burger'], ['WMTx', 'basket'], ['PGx', 'shampoo'], ['XOMx', 'fuel'], ['BRK.Bx', 'battery']]
  .map(([symbol, icon]) => ({ symbol, icon, name: asset[symbol].name }));
const MATCHUPS = [['NVIDIA vs Tesla', 'NVDAx,TSLAx'], ['Gold vs S&P 500', 'GLDx,SPYx'], ['Coke vs Pepsi', 'KOx,PEPx'], ['Apple vs Microsoft', 'AAPLx,MSFTx'], ['S&P 500 vs Nasdaq-100', 'SPYx,QQQx'], ['NVIDIA vs AMD', 'NVDAx,AMDx'], ['Big tech', 'AAPLx,AMZNx,GOOGLx,METAx']];
const closes = JSON.parse(readFileSync(new URL('../public/closes.json', import.meta.url)));
const QUIZ_ICONS = { Apple: 'phone', Amazon: 'box', Tesla: 'charger', Netflix: 'tv', 'McDonald\'s': 'burger', 'Coca-Cola': 'cans', Starbucks: 'cup', Nike: 'shoe', 'S&P 500': 'pie', Gold: 'ring' };

export const home = {
  path: '/', file: 'index.html', cls: 'home',
  title: 'Ownback · Own a piece of what you buy, in tokenized stocks and gold',
  description: 'A small share of every purchase goes into the companies behind it: Apple, Amazon, even gold. You approve every buy, and the shares land in your own wallet.',
  ld: [ORG,
    { '@type': 'WebSite', '@id': `${SITE}/#site`, url: `${SITE}/`, name: 'Ownback', publisher: { '@id': `${SITE}/#org` }, inLanguage: 'en' },
    { '@type': 'WebApplication', '@id': `${SITE}/#app`, name: 'Ownback', url: APP, applicationCategory: 'FinanceApplication', operatingSystem: 'Web (installable PWA)', description: 'Turn receipts into tokenized stocks, index funds and gold in your own wallet, by saving a share of each purchase for the companies behind it. You approve every buy.', publisher: { '@id': `${SITE}/#org` } },
    faqLd('/', homeFaqs)],
  scripts: ['/js/config.js', '/js/app.js', '/js/prices.js', '/js/run.js'], modules: ['/js/lab.js'],
  body: `${sprite}
<section class="run" id="run" aria-label="How a receipt becomes a portfolio">
  <div class="stage" id="stage">
    ${MARK.replace('<svg ', '<svg class="sun" ')}
    <div class="copy" id="copy">
      <span class="tag">you approve every buy</span>
      <h1>Own what<br>you <span class="blk">buy.</span></h1>
      <p class="lede">A small share of every purchase goes into the companies behind it. You approve every buy. The shares land in your own wallet.</p>
      <div class="ctas"><a class="btn btn-green" href="${APP}" data-launch>Launch the app</a><a class="btn btn-line" href="#steps" id="howlink">How it works</a></div>
    </div>
    <div class="belt" id="belt" role="group" aria-labelledby="pickh">
      <div class="belthead"><p id="pickh">What did you buy? <span>Tap it through the till.</span></p><div class="nudge"><button type="button" data-dir="-1" aria-label="Earlier products">←</button><button type="button" data-dir="1" aria-label="More products">→</button></div></div>
      <div class="track" id="track"><div class="goods" id="goods">${ITEMS.map((it, i) => `<button type="button" class="good" data-i="${i}" aria-pressed="${STARTERS.includes(i)}">${good(it.icon)}<span><b>${esc(it.name)}</b><i>$${it.usd.toFixed(2)}</i></span></button>`).join('')}</div></div>
    </div>
    <div class="dock" id="dock" aria-hidden="true"></div>
    <div class="beat b2 scene" id="jars">
      <div class="plate" id="plate"><img src="/img/09-jars.webp" alt="Three glass jars filling with gold slices" width="1376" height="768">
        <span class="jartag" style="left:29.6%">Makers<b id="j0"></b></span><span class="jartag" style="left:50%">Parts<b id="j1"></b></span><span class="jartag" style="left:70.4%">Materials<b id="j2"></b></span></div>
    </div>
    <div class="printer" id="printer">
      <div class="slot" id="slot" aria-hidden="true"></div>
      <div class="feed"><div class="paper" id="paper">
        <div class="phead"><b>${MARK}Ownback</b><span>What you bought</span></div>
        <ul id="lines" aria-live="polite">${STARTERS.map((i) => `<li>${good(ITEMS[i].icon)}<b>${esc(ITEMS[i].name)}</b><span>$${ITEMS[i].usd.toFixed(2)}</span></li>`).join('')}</ul>
        <dl><div><dt>You spent</dt><dd id="spent"></dd></div><div class="back"><dt>Owned back, 5%</dt><dd id="saved"></dd></div></dl>
        <p>Example shelf prices. Token prices from ${pricedLabel}.</p>
      </div></div>
    </div>
    <div id="steps"></div>
    ${step(0, '<b>What if every order</b><br><b>came with</b> <em>a piece of the company</em>', 'inside the box')}
    ${step(1, '<em>5% of every order,</em><br><b>saved in your own jars.</b>', 'in digital dollars')}
    ${step(2, '<b>You see the price</b><br><em>and every fee.</em>', 'nothing buys until you tap', `<div class="handset" id="handset" aria-hidden="true"><div class="hs">
        <small>Ready to buy</small><strong id="a-name"></strong>
        <dl><div><dt>You pay</dt><dd id="a-pay"></dd></div><div><dt>Price</dt><dd id="a-price"></dd></div><div><dt>Trading cost</dt><dd id="a-cost"></dd></div><div><dt>Network fee</dt><dd>shown live</dd></div><div class="get"><dt>You get</dt><dd id="a-get"></dd></div></dl>
        <span class="approve" id="approve"><i></i><b>Approve buy</b></span><small class="eg">Example screen</small></div></div>`)}
    ${step(3, '<b>Own a piece of</b><br><em>what you buy.</em>', 'in your own wallet, not ours', `<div class="folio"><svg id="pie" viewBox="-120 -120 240 240" role="img" aria-label="Your example portfolio as a pie"></svg><ul id="folio"></ul><p class="fine">70% to makers, 30% to the companies behind them and the raw materials. The app works out the real split for each product.</p></div>`)}
    <canvas id="fly" aria-hidden="true"></canvas>
    <nav class="rail" id="rail" aria-label="Four steps">${STEPS.map(([t], i) => `<button type="button" data-step="${i}"><i>0${i + 1}</i>${t}</button>`).join('')}</nav>
  </div>
</section>

<section class="inside" id="inside" aria-labelledby="insideh">
  <div class="opened" id="opened">
    <div class="say"><h2 class="cap" id="insideh"><b>Every product</b><br><b>is</b> <em>many companies.</em></h2>
      <p>Open up one iPhone and you find a supply chain. Ownback reads it off your receipt and saves a little for the companies inside. <a href="/learn/whos-behind-your-iphone">Who’s behind your iPhone?</a></p>
      <div class="ledger"><p>Where your share goes</p><div class="ledgerbar" aria-hidden="true"><i></i><i></i><i></i></div>
        <dl><div><dt>Made it <span>Apple</span></dt><dd>70%</dd></div><div><dt>Behind it <span>TSMC, Qualcomm, Corning</span></dt><dd>20%</dd></div><div><dt>Raw materials <span>gold, silver</span></dt><dd>10%</dd></div></dl></div>
    </div>
    <div class="teardown">
      <div class="rig" id="rig" role="img" aria-label="An iPhone taken apart into five layers: cover glass, display, battery, the body with its logic board, and the back with its charging coil">${LAYERS.map(([k, x, y, w, h, cx, cy]) => `<img src="/img/phone/${k}.webp" alt="" width="${w}" height="${h}" loading="lazy" decoding="async" data-c="${cx},${cy}" data-e="${x},${y}" style="left:${share(x, RIG[0])};top:${share(y, RIG[1])};width:${share(w, RIG[0])}">`).join('')}</div>
      <ul class="makers" id="makers">${MAKERS.map(([co, what, x, y, side, align, sym]) => `<li class="${side} ${align}${asset[sym] ? ' own' : ''}" data-at="${x},${y}"><b>${co}</b><span>${what}</span></li>`).join('')}</ul>
      <p class="fine"><i class="owndot"></i>Green: you can own it on Ownback today. Illustration based on an iPhone 13 Pro, chip positions simplified.<span class="src"> Chip makers from the <a href="https://www.ifixit.com/Guide/iPhone+13+Pro+Chip+ID/144993" rel="noopener">iFixit</a> and <a href="https://www.techinsights.com/blog/teardown/apple-iphone-13-pro-teardown" rel="noopener">TechInsights</a> teardowns.</span> Not affiliated with Apple.</p>
    </div>
  </div>
</section>

<section class="why" aria-labelledby="whyh">
  <div class="wrap">
    <h2 id="whyh">$8,250 on Apple. <span class="blk">$0 of Apple.</span></h2>
    <div class="bars" role="img" aria-label="$8,250 spent on Apple products compared with about $38,200 if the same money had bought Apple stock">
      <div><span style="width:${(story.spent / story.value * 100).toFixed(1)}%"></span><b>${usd(story.spent)}</b><em>spent on Apple things, 2016 to 2025</em></div>
      <div class="win"><span style="width:100%"></span><b>${usd(Math.round(story.value / 100) * 100)}</b><em>if it had bought Apple stock each year instead</em></div>
    </div>
    <div class="cols2"><p>In ten years one of us bought iPhones, a MacBook and AirPods. We bought everything Apple makes, and never a piece of Apple. Ownback is the fix.</p>
    <p class="fine">One buy at each year-end, valued at Apple’s ${prices.latestLabel} close, before dividends and fees. Apple did unusually well. Nike, bought the same way, lost money. <a href="/what-if">Run your own numbers</a></p></div>
  </div>
</section>

<section class="rewindband" id="play" aria-labelledby="labh">
  <div class="wrap">
    <div class="rhead"><h2 id="labh">Rewind <span class="blk">your month.</span></h2>
    <p class="sub">Pick a match, or build your own. Press play and watch ten years go by, month by month.</p></div>
    <div class="tickets" id="matchups" role="group" aria-label="Popular matches"><button type="button" class="ticket" data-m="receipt" aria-pressed="true">My receipt vs S&amp;P 500</button>${MATCHUPS.map(([n, m]) => `<button type="button" class="ticket" data-m="${m}" aria-pressed="false">${esc(n)}</button>`).join('')}</div>
    <div class="slot" aria-hidden="true"></div>
    <div class="sheetwrap"><form class="sheet" id="rewind">
      <p class="madlib">What if my <select id="r-habit" aria-label="Habit">${HABITS.map(([n, v]) => `<option value="${v}">${n}</option>`).join('')}<option value="">spending</option></select> money, <span class="amt">$<input id="r-amt" type="number" inputmode="numeric" min="1" max="100000" step="1" value="160" aria-label="Amount in dollars"></span> <select id="r-mode" aria-label="How often"><option value="">every month</option><option value="1">just once</option></select>, had bought these since <select id="r-from" aria-label="Start year">${Array.from({ length: 11 }, (_, i) => 2015 + i).map((y) => `<option${y === 2016 ? ' selected' : ''}>${y}</option>`).join('')}</select>?</p>
      <div class="race">
        <div class="track-c">
          <div class="plot" id="plot"></div>
          <div class="deck"><button type="button" class="btn btn-ink" id="r-play">▶ Play</button><input type="range" id="scrub" min="0" max="1" value="1" aria-label="Month shown"></div>
        </div>
        <div class="podium"><p class="when" id="when"></p><ul class="ranks" id="ranks"></ul></div>
      </div>
      <p class="lesson" id="r-lesson" aria-live="polite"></p>
      <fieldset class="tray"><legend>Swap in anything. <span>Up to four at a time.</span></legend><div class="tiles" id="tray">${RACERS.map((x) => `<button type="button" class="tile" data-s="${esc(x.symbol)}" aria-pressed="false">${good(x.icon)}<span>${esc(x.name)}</span></button>`).join('')}</div></fieldset>
      <details class="tbl"><summary>See the numbers</summary><div class="tablewrap" id="r-table" tabindex="0" role="region" aria-label="Year by year values"></div></details>
      <p class="fine">Bought at each month’s closing price and valued at the ${closes.label} close. Uses the real shares, and the SPY, QQQ and GLD funds. Dividends and fees are left out. The past doesn’t predict the next ten years. <a href="/stocks">See what the tokens cost to buy</a></p>
    </form></div>
  </div>
</section>

<section class="lab" id="quiz" aria-label="Quiz">
  <div class="wrap">
    <div class="card guess" id="guess">
      <div class="ghead"><h2>Which <span class="blk">grew more?</span></h2><p id="g-count" aria-live="polite"></p></div>
      <p id="g-ask">You put $100 in each at the end of 2016. Which is worth more in ${prices.latestLabel}?</p>
      <div class="duel" id="duel"></div>
      <div class="glesson" id="g-lesson" aria-live="polite"></div>
    </div>
  </div>
  <script type="application/json" id="labdata">${ldJson({ items: ITEMS, racers: RACERS, icons: QUIZ_ICONS, brands: Object.values(prices.brands).map(({ name, spendOn, latest, dec }) => ({ name, spendOn, latest, base: dec[2016] })), bench: prices.benchmarks })}</script>
</section>

<section class="market" aria-labelledby="mkth">
  <div class="wrap slab">
    <div class="slabhead"><h2 id="mkth">Or skip the receipt and pick a stock</h2><p>${LIVE_NOTE} Buy costs and pools checked ${checkedLabel}.</p></div>
    ${table(FEATURED, 'Popular tokens with live price and measured cost')}
    <a class="more-link" href="/stocks">See all ${data.assets.length} tokens with enough money behind them</a>
  </div>
</section>

<section class="own" aria-labelledby="ownh">
  <div class="wrap">
    <h2 id="ownh">Know what <span class="blk">you own.</span></h2>
    <div class="pair">
      <div><h3>You get</h3><ul>
        <li>A token that follows the share price, up and down</li>
        <li>One real share held by a custodian for each token, says the issuer</li>
        <li>Dividends, reinvested as a bigger balance</li>
        <li>The token in your own wallet, which Ownback can’t spend from without your approval</li>
      </ul></div>
      <div><h3>You don’t get</h3><ul>
        <li>Your name on the company’s shareholder list</li>
        <li>A vote</li>
        <li>The protection a regulated broker account gives you</li>
        <li>Any promise about returns</li>
      </ul></div>
    </div>
    <div class="path"><p>Never bought a stock or a crypto token? Read these four in order. About 20 minutes, no account needed.</p>
    <ol>
      <li><a href="/learn/crypto-basics">What a wallet, a blockchain and USDC are</a></li>
      <li><a href="/learn/tokenized-stocks">What a tokenized stock is</a></li>
      <li><a href="/learn/are-tokenized-stocks-safe">What can go wrong</a></li>
      <li><a href="/learn/how-to-buy-tokenized-stocks">How to make a small first buy</a></li>
    </ol></div>
  </div>
</section>

<section class="rewardband" aria-labelledby="rewh">
  <div class="wrap">
    <div><h2 id="rewh">Points for good habits</h2>
    <p>Add receipts, keep money in your account, invite a friend. 1,000 points are worth $1 in USDC.</p></div>
    <a class="btn btn-gold" href="/rewards">How rewards work</a>
  </div>
</section>

<section class="hood" aria-labelledby="hoodh">
  <div class="wrap">
    <h2 id="hoodh">We itemise <span class="blk">ourselves too.</span></h2>
    <p class="sub">Everything Ownback runs on, and what each part does for you.</p>
    <div class="bills">${bill('Your money moves on', RAILS)}${bill('We build with', STACK)}</div>
    <p class="fine">Logos belong to their owners. Using their technology doesn’t mean they endorse Ownback.</p>
  </div>
</section>

<section class="ask" aria-labelledby="faqh">
  <div class="wrap">
    <h2 id="faqh">Questions people ask first</h2>
    ${faqHtml(homeFaqs)}
  </div>
</section>

<section class="join" id="join" aria-labelledby="joinh">
  <div class="wrap">
    <div><h2 id="joinh">Own a <span class="blk">piece.</span></h2><p>The app is live with real money. Start now, or leave your email and we’ll tell you what’s new.</p><div class="ctas"><a class="btn btn-green" href="${APP}" data-launch>Launch the app</a></div></div>
    <form id="joinform" novalidate>
      <label for="email">Email</label>
      <div class="field"><input id="email" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="you@example.com"><button class="btn btn-ink" id="joinbtn" type="submit">Keep me posted</button></div>
      <div class="hp" aria-hidden="true"><label for="company">Company</label><input id="company" name="company" tabindex="-1" autocomplete="off"></div>
      <p class="fine">Only for the occasional Ownback update. No spam, unsubscribe any time.</p>
      <p class="err" id="joinerr" role="alert"></p>
    </form>
  </div>
</section>`,
};

// ---------- /stocks ----------
const stockFaqs = [
  ['Which tokenized stocks have the best liquidity?', `On ${checkedLabel}, the biggest trading pools on Solana among the tokens we checked were ${tiers.easy.slice(0, 5).map((a) => `${a.symbol} (${pool(a.poolUsd)})`).join(', ')}. This changes, so look at the date on the table.`],
  ['Why does pool size matter?', 'Every buy takes tokens out of a pool of money. In a big pool a $50 buy barely moves the price. In a small one you pay more than the going rate, and you may get less back when you sell.'],
  ['Can I buy tokens that aren’t on this list?', `The app lists more, but on the day we checked their public pools were too small for a $50 buy under 5%. Some, mostly Ondo’s, can still get a fair price from market makers, so look at the quote before you approve.`],
  ['Are these recommendations?', 'No. The table shows which tokens are cheap to trade, not which companies are good investments.'],
];
export const stocks = {
  path: '/stocks', file: 'stocks.html', date: data.checkedAt.slice(0, 10),
  title: 'Tokenized stocks list: which xStocks are liquid, and what they cost · Ownback',
  description: `We checked ${data.tokensChecked.toLocaleString('en-US')} tokenized stocks on Solana. ${data.assets.length} had pools deep enough to buy $50 for under 5%. See each one’s price, buy cost and pool size.`,
  ld: [
    { '@type': 'Dataset', '@id': `${SITE}/stocks#data`, name: 'Tokenized stock liquidity and buy cost on Solana', description: `Measured cost of a $50 buy, pool size and price gap to the real share for ${data.assets.length} tokenized stocks, index funds and commodities on Solana.`, url: `${SITE}/stocks`, dateModified: data.checkedAt.slice(0, 10), creator: { '@id': `${SITE}/#org` }, isAccessibleForFree: true, variableMeasured: ['Cost of a $50 buy', 'Pool size in USD', 'Price gap to the real share'] },
    crumbs('/stocks', 'Stocks'), faqLd('/stocks', stockFaqs)],
  scripts: ['/js/prices.js'],
  body: `
<article class="wide">
  <h1>Tokenized stocks you can <span class="blk">actually trade</span></h1>
  <p class="lede">Thousands of tokenized stocks exist. Most have almost no money in their public pools, so a simple swap is expensive and selling is harder. We looked at ${data.tokensChecked.toLocaleString('en-US')} tokens on Solana and asked one question: can you buy $50 of it for under 5% in costs? <strong>${data.assets.length} passed.</strong></p>
  <p class="meta">${LIVE_NOTE} Costs and pools checked <time datetime="${data.checkedAt.slice(0, 10)}">${checkedLabel}</time>.</p>

  <h2>Easy to trade</h2>
  <p>At least $100,000 in the pools, and a $50 buy costs 1.5% or less. The price of every token here was within ${maxGap(tiers.easy).toFixed(1)}% of the real share on ${pricedLabel}.</p>
  ${table(tiers.easy, 'Tokens that are easy to trade')}

  <h2>Tradable, but look at the cost</h2>
  <p>Either a smaller pool, or a higher cost. Fine for small amounts if the percentage still makes sense to you.</p>
  ${table(tiers.ok, 'Tokens that are tradable at a higher cost')}

  <h2>Thin: be careful</h2>
  <p>Under $10,000 in the pools. A $50 buy went through, but a bigger one could cost far more, and the price can sit away from the real share: up to ${maxGap(tiers.thin).toFixed(1)}% on ${pricedLabel}. A low cost here is a snapshot of a tiny pool, not a bargain.</p>
  ${table(tiers.thin, 'Thinly traded tokens')}

  <a class="btn btn-green" href="${APP}" data-launch>Open the app</a>

  <div class="doc">
  <h2>How we measure</h2>
  <ul>
    <li><strong>Cost to buy $50</strong> is the difference between $50 and the value of the tokens you’d receive, using a real quote from Jupiter, which compares Solana’s exchanges. It leaves out the network fee and any Ownback fee, which the app shows before you approve.</li>
    <li><strong>Pool size</strong> is the money Jupiter reports in the token’s trading pools.</li>
    <li><strong>vs real share</strong> compares the token’s price with the share price Jupiter reports for the company. When the US market is closed, that share price stands still while the token can keep moving.</li>
    <li>Tokens over 5% in costs are left out. That’s the app’s default fee limit. Tokens with under $1,000 in their pools count as not passing, and we don’t ask for a quote.</li>
    <li>This is a test of public pools. Market makers can fill an order at a fair price when the pools are empty, which matters most for Ondo tokens. <a href="/learn/xstocks-vs-ondo">We measured the difference.</a></li>
    <li>Where a company has both an xStock and an Ondo token, we checked the xStock.</li>
  </ul>
  <p>Quoting a number from this page? Please link to it and include the date.</p>
  <h2 id="faq">Questions</h2>
  ${faqHtml(stockFaqs)}
  <p class="next">Next: <a href="/learn/xstocks-vs-ondo">xStocks and Ondo compared</a>, or <a href="/learn/are-tokenized-stocks-safe">what can go wrong</a>.</p>
  </div>
</article>`,
};

// ---------- /rewards ----------
const rewardFaqs = [
  ['How much is a point worth?', '1,000 points are worth $1, paid in USDC. That’s also the smallest amount you can redeem.'],
  ['When can I cash out?', 'The Rewards page in the app shows whether redeeming is open. We open it only when the reward pool holds enough money to cover it. Every payout is checked by a person first.'],
  ['Do I have to buy anything to earn?', 'No. You can earn from adding receipts and inviting friends. Keeping money in your account is a separate task, and that money stays yours the whole time.'],
  ['What if prices fall while I’m keeping money in?', 'The task looks at the total value of your account. If it drops under the target, the clock pauses and you get 48 hours to top up. Points don’t protect you from a loss, so don’t invest just to earn them.'],
];
export const rewards = {
  path: '/rewards', file: 'rewards.html',
  title: 'Ownback Rewards: earn points worth USDC for saving and sharing',
  description: 'Earn points for adding receipts, keeping money in your Ownback account and inviting friends. 1,000 points are worth $1 in USDC. How it works and the limits.',
  ld: [crumbs('/rewards', 'Rewards'), faqLd('/rewards', rewardFaqs)],
  scripts: [],
  body: `
<article class="wide rewards">
  <div class="split">
    <div>
      <h1>Points for good habits, <span class="blk">paid in dollars</span></h1>
      <p class="lede">Do small things that help you save, and earn points. 1,000 points are worth $1 in USDC, a digital dollar, sent to your own wallet.</p>
      <a class="btn btn-green" href="${APP}" data-launch>See today’s tasks</a>
    </div>
    ${phone('rewards', 'The Rewards screen in the Ownback app with points, tasks and progress').replace(' loading="lazy"', '')}
  </div>
  <div class="doc">
  <h2>What earns points</h2>
  <dl class="tasks">
    <div><dt>Add receipts</dt><dd>Points for each new receipt the app can read, up to a weekly limit. Duplicates and hand-typed entries don’t count.</dd></div>
    <div><dt>Keep money in</dt><dd>Hold at least the target amount for the number of days shown. Your dollars, stocks and gold all count. Borrowed money doesn’t.</dd></div>
    <div><dt>Invite a friend</dt><dd>You earn when your friend adds a receipt and keeps money in too, not just for signing up.</dd></div>
    <div><dt>Short campaigns</dt><dd>Limited tasks that come and go. Each one shows how many places are left.</dd></div>
  </dl>
  <p>The points for each task are in the app, because they change. Once you start a task, it keeps the points it had on that day.</p>
  <h2>The rules, plainly</h2>
  <ul>
    <li>Tasks have limits on people and points. When one is full, it says so.</li>
    <li>One set of rewards per person. Fake accounts and copied receipts are rejected.</li>
    <li>A person checks every payout before it’s sent.</li>
    <li>Rewards are a thank-you, not a return on your money. We can change or end a task; points you’ve already earned stay.</li>
    <li>Rewards may count as income where you live.</li>
  </ul>
  <h2 id="faq">Questions</h2>
  ${faqHtml(rewardFaqs)}
  </div>
</article>`,
};

// ---------- /about ----------
export const about = {
  path: '/about', file: 'about.html',
  title: 'About Ownback: who we are and how we check our facts',
  description: 'Ownback helps people outside the US own a piece of the companies they buy from. What we do, how we make money, how we check our facts, and how to reach us.',
  ld: [ORG, { '@type': 'AboutPage', '@id': `${SITE}/about#page`, url: `${SITE}/about`, about: { '@id': `${SITE}/#org` } }, crumbs('/about', 'About')],
  body: `
<article class="doc">
  <h1>We bought everything Apple makes, and never <span class="blk">a piece of Apple</span></h1>
  <p class="lede">Ten years of iPhones, a MacBook and AirPods came to about $8,250. The same money put into Apple stock each year would be worth about $38,200. That’s why Ownback exists.</p>
  <p>Ownback began in November 2026 at an ETHGlobal hackathon and now runs on live networks with real money. It’s early software from a small project. Start with an amount you could afford to lose.</p>
  <p><a href="/what-if">Run the numbers on your own spending</a>, or <a href="/story">watch the story as a film</a>.</p>

  <h2>What we do and don’t do</h2>
  <ul>
    <li>We build the app that finds a price, shows the costs and prepares the trade. You approve it.</li>
    <li>We don’t issue the tokens. xStocks and Ondo do, under their own terms.</li>
    <li>We don’t hold your money. It sits in a wallet made for you when you sign in.</li>
    <li>We don’t give investment advice, and we’re not a broker.</li>
  </ul>

  <h2>How we make money</h2>
  <p>There’s no subscription. If Ownback charges a fee on a buy, it appears on its own line, in dollars, before you approve. No company pays to appear on this site, and there are no affiliate links.</p>

  <h2>How we check what we publish</h2>
  <ul>
    <li>Rules, fees and rights come from the issuer’s or regulator’s own pages, linked at the end of each guide.</li>
    <li>Costs and pool sizes are our own measurements, with the date. <a href="/stocks">See how we measure.</a></li>
    <li>We use AI tools to help research and draft.</li>
    <li>We say when Ownback is the wrong choice.</li>
  </ul>
  <p>Found a mistake? Write to <a href="mailto:contact@ownback.tech">contact@ownback.tech</a> and we’ll correct the page and its date.</p>

  <h2>Find us</h2>
  <ul>
    <li><a href="https://x.com/ownbacktech">X</a></li>
    <li><a href="https://www.youtube.com/@ownbacktech">YouTube</a></li>
    <li><a href="https://github.com/t-phoenix/Ownback">GitHub</a>, where the code is</li>
  </ul>
</article>`,
};

// ---------- /learn ----------
export const learn = (guides) => {
  const by = Object.fromEntries(guides.map((g) => [g.path, g]));
  const item = (p) => { const g = by[p]; if (!g) throw new Error(`/learn lists ${p}, which doesn't exist`); return `<li><a href="${p}"><b>${esc(g.short)}</b><span>${esc(g.teaser)}</span></a></li>`; };
  const start = ['/learn/crypto-basics', '/learn/tokenized-stocks', '/learn/are-tokenized-stocks-safe', '/learn/how-to-buy-tokenized-stocks'];
  const choose = ['/learn/tokenized-sp500', '/learn/tokenized-gold', '/learn/xstocks-vs-ondo', '/learn/buy-us-stocks-from-abroad'];
  const rest = guides.map((g) => g.path).filter((p) => !start.includes(p) && !choose.includes(p));
  return {
    path: '/learn', file: 'learn.html',
    title: 'Learn to invest in tokenized stocks, from zero · Ownback',
    description: 'Plain guides for beginners: what crypto wallets and USDC are, how tokenized stocks, gold and index funds work, what can go wrong, and how to make a first buy.',
    ld: [{ '@type': 'CollectionPage', '@id': `${SITE}/learn#page`, url: `${SITE}/learn`, name: 'Ownback guides', hasPart: guides.map((g) => ({ '@type': 'Article', headline: g.h1, url: SITE + g.path })) }, crumbs('/learn', 'Learn')],
    body: `
<article class="wide">
  <h1>Learn it before <span class="blk">you buy it</span></h1>
  <p class="lede">Plain words, dated facts and links to the source. If you’re new, read the first four in order.</p>
  <h2>Start here</h2>
  <ol class="guides numbered">${start.map(item).join('')}</ol>
  <h2>Choose what to buy, and where</h2>
  <ul class="guides">${choose.map(item).join('')}</ul>
  <h2>Own what you already buy</h2>
  <ul class="guides">${rest.map(item).join('')}</ul>
</article>`,
  };
};

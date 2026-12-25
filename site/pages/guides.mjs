// The guides added 25 Dec 2026. One question per page; every outside fact has a source with the date it was checked.
import { APP, NOT_FOR, data, asset, tiers, checkedLabel, pricedLabel, cost, costUsd, pool, gap, pct, maxGap } from './layout.mjs';

const D = { date: '2026-12-25', dateLabel: '25 Dec 2026' };
const total = data.tokensChecked.toLocaleString('en-US');
// $50 quotes from Jupiter, 24 Dec 2026 20:34 UTC, valued at the real share price: pools only, then best offer.
const PAIRS = [
  ['Apple', 'AAPLx', '49.81', '49.92', 'AAPLon', '14.02', '49.65'],
  ['NVIDIA', 'NVDAx', '49.86', '49.83', 'NVDAon', '40.85', '49.70'],
  ['Tesla', 'TSLAx', '50.03', '49.98', 'TSLAon', '13.01', '49.87'],
  ['S&amp;P 500', 'SPYx', '49.55', '49.94', 'SPYon', '49.31', '49.30'],
  ['Gold fund', 'GLDx', '49.99', '49.96', 'GLDon', '35.49', '49.79'],
];
const measured = (s) => `${costUsd(asset[s].costBps)} (${cost(asset[s].costBps)})`;
const SRC = {
  xfaq: ['xStocks: frequently asked questions', 'https://docs.xstocks.fi/docs/frequently-asked-questions'],
  xlegal: ['xStocks: legal overview', 'https://docs.xstocks.fi/docs/product-legal-overview'],
  xdiv: ['xStocks: dividends and stock splits', 'https://docs.xstocks.fi/docs/dividends-and-stock-splits'],
  xhome: ['xStocks: availability', 'https://xstocks.fi/'],
  oelig: ['Ondo Stocks: eligibility', 'https://docs.ondo.finance/ondo-stocks/eligibility'],
  ofees: ['Ondo Stocks: fees and taxes', 'https://docs.ondo.finance/ondo-stocks/fees-and-taxes'],
  otrust: ['Ondo Stocks: trust and transparency', 'https://docs.ondo.finance/ondo-stocks/trust-and-transparency'],
  ohours: ['Ondo Stocks: market hours', 'https://docs.ondo.finance/ondo-stocks/market-hours-and-trading-availability'],
  ours: ['Ownback: measured buy costs and pool sizes', 'https://www.ownback.tech/stocks'],
};

export const tokenized = {
  ...D, published: '2026-12-02', path: '/learn/tokenized-stocks', image: '/img/guides/tokenized-stocks.jpg', alt: 'A hand tapping a phone on a sunlit wooden table beside a coffee mug', file: 'learn/tokenized-stocks.html', short: 'What is a tokenized stock?',
  teaser: 'What you own, what you don’t, and why the price stays close to the real share.',
  title: 'What are tokenized stocks? How they work vs regular stocks',
  description: 'A tokenized stock is a token that tracks a real share held by a custodian. What you own, how dividends work, and how far prices drift from the real share.',
  h1: 'What is a tokenized stock?',
  lede: 'A tokenized stock is a digital token that follows the price of a real share. A company called the issuer buys the share, locks it with a custodian, and creates one token for it.',
  body: `
<p>So if Apple rises 2%, its token should rise about 2%. You can buy a fraction of one, hold it in your own wallet, and sell it at any hour.</p>
<p>What you hold is not the share itself. In the words of xStocks, the largest family on Solana, each token is a “tracker certificate”: a kind of debt the issuer owes you, backed by the share.</p>

<h2>Tokenized stocks vs regular stocks</h2>
<div class="tablewrap"><table>
  <thead><tr><th></th><th>Tokenized stock (xStocks)</th><th>Regular stock at a broker</th></tr></thead>
  <tbody>
    <tr><td>What you own</td><td>A token backed one-to-one by a share</td><td>The share, usually held for you by the broker</td></tr>
    <tr><td>Voting</td><td>No</td><td>Usually yes</td></tr>
    <tr><td>Dividends</td><td>Reinvested: your token balance grows</td><td>Paid in cash</td></tr>
    <tr><td>Where it’s kept</td><td>Your own crypto wallet</td><td>Your broker account</td></tr>
    <tr><td>Trading hours</td><td>Any time, though prices are less reliable when the US market is shut</td><td>Mostly US market hours</td></tr>
    <tr><td>If the firm fails</td><td>A security agent can sell the shares and pay token holders</td><td>Your country’s investor protection rules may cover you</td></tr>
    <tr><td>Smallest buy</td><td>Cents, depending on the app</td><td>Depends on the broker</td></tr>
  </tbody>
</table></div>

<h2>How do dividends work?</h2>
<p>You don’t get cash. The issuer reinvests the dividend, and your balance goes up a little. xStocks uses a number called a multiplier. If Apple pays a dividend, the multiplier might move from 1.0 to 1.008, so 1 token shows as 1.008.</p>
<p>The dividend may be smaller than you expect. The US taxes dividends paid to foreign holders, and issuers reinvest what’s left. Ondo says it receives 70 cents of each dollar from US companies.</p>

<h2>Does the price really match the share?</h2>
<p>In a busy pool, closely. We compared all ${data.assets.length} tokens on <a href="/stocks">our list</a> with their real shares on ${pricedLabel}:</p>
<div class="tablewrap"><table>
  <thead><tr><th>Tokens with</th><th>Biggest gap to the real share</th></tr></thead>
  <tbody>
    <tr><td>Large pools (over $100,000, low cost)</td><td>${maxGap(tiers.easy).toFixed(2)}%</td></tr>
    <tr><td>Thin pools (under $10,000)</td><td>${maxGap(tiers.thin).toFixed(2)}%</td></tr>
  </tbody>
</table></div>
<p>Approved firms can create or redeem tokens with the issuer at the share’s market price. If a token gets cheap, they buy it and redeem it, which pushes the price back. That only works while the issuer is open, five days a week, and only where there’s enough money to make it worth doing.</p>

<h2>Things that look like tokenized stocks but aren’t</h2>
<ul>
  <li><strong>Perpetuals (“perps”) and CFDs</strong> are bets on a price, often with borrowed money. No share stands behind them, and you can lose your whole stake quickly.</li>
  <li><strong>Copycat tokens</strong> use a famous name with nothing behind it. Check the token’s address against the issuer’s own list.</li>
  <li><strong>Pre-IPO tokens</strong> track private companies. There’s no public share price to compare them with.</li>
</ul>

<h2>When a regular broker is better</h2>
<p>Use a broker if you want to vote, want your country’s investor protection, hold shares in a tax-friendly account, or invest larger sums. Tokens make most sense for small amounts, or where a broker is hard to reach.</p>`,
  faqs: [
    ['Are tokenized stocks real stocks?', 'No. They’re tokens backed by real shares that the issuer holds with a custodian. You get the price movement and reinvested dividends, but no vote and no place on the shareholder list.'],
    ['Do tokenized stocks pay dividends?', 'Not in cash. xStocks and Ondo both reinvest dividends, after tax, so each holder’s balance or token value grows instead.'],
    ['Can I trade tokenized stocks at the weekend?', 'Yes, on crypto exchanges. The real market is closed then, so the token price can drift and there may be less money in the pools.'],
    ['Who can’t buy tokenized stocks?', `xStocks isn’t offered to residents of ${NOT_FOR}. Ondo has its own list, and in some countries it only accepts professional investors.`],
  ],
  sources: [SRC.xfaq, SRC.xlegal, SRC.xdiv, SRC.xhome, SRC.ofees, SRC.ours],
  next: ['/learn/are-tokenized-stocks-safe', '/stocks'],
};

export const guides = [
  {
    ...D, path: '/learn/crypto-basics', file: 'learn/crypto-basics.html', short: 'Crypto basics for stock investors',
    teaser: 'Wallets, blockchains and USDC, explained with things you already know.',
    title: 'Crypto basics for beginners: wallets, USDC and blockchains',
    description: 'New to crypto? What a wallet, a blockchain, USDC and a network fee are, in plain words, plus the five safety rules to know before you put any money in.',
    h1: 'Crypto basics, for people who just want to buy a stock',
    lede: 'You need to understand five words before you buy a tokenized stock: blockchain, wallet, token, stablecoin and network fee. You don’t need to buy Bitcoin.',
    body: `
<h2>The five words</h2>
<dl class="terms">
  <div><dt>Blockchain</dt><dd>A public record of who owns what, kept by thousands of computers instead of one bank. Solana and Ethereum are blockchains. Anyone can read them, and past entries can’t be quietly edited.</dd></div>
  <div><dt>Wallet</dt><dd>An app that proves you’re allowed to move what you own. It has a public address, like an account number, and a secret key, like a signature nobody can copy unless you give it away.</dd></div>
  <div><dt>Token</dt><dd>One thing recorded on a blockchain. It can stand for a dollar, a share of Apple, or nothing at all. The name on it proves nothing; what matters is who issued it.</dd></div>
  <div><dt>Stablecoin</dt><dd>A token meant to stay at $1. USDC is one, issued by a company called Circle, which says each one is backed by cash and similar reserves and can be swapped back for a dollar.</dd></div>
  <div><dt>Network fee</dt><dd>A small charge for using the blockchain, also called gas. On Solana it’s usually well under a cent or two, though the first time you buy a new token there’s a small set-up cost too.</dd></div>
</dl>

<h2>The same things, in broker language</h2>
<div class="tablewrap"><table>
  <thead><tr><th>At a stock broker</th><th>In crypto</th><th>What’s different</th></tr></thead>
  <tbody>
    <tr><td>Your account</td><td>Your wallet</td><td>Nobody can reset it for you if you lose the only key</td></tr>
    <tr><td>Cash balance</td><td>USDC</td><td>Issued by a company, with no bank deposit insurance</td></tr>
    <tr><td>The stock exchange</td><td>A pool of tokens and dollars</td><td>Open all day; small pools give bad prices</td></tr>
    <tr><td>Placing an order</td><td>Signing a transaction</td><td>It settles in seconds and can’t be reversed</td></tr>
    <tr><td>Commission</td><td>Network fee and trading cost</td><td>The trading cost is hidden in the price unless an app shows you</td></tr>
  </tbody>
</table></div>

<h2>Is USDC really always a dollar?</h2>
<p>Almost always, not always. In March 2023 a US bank holding $3.3 billion of Circle’s reserves failed, and USDC briefly traded near $0.88. It returned to $1 within days, once the deposits were guaranteed. Treat it as money you’re using, not a savings account.</p>

<h2>Five rules that prevent most losses</h2>
<ol>
  <li><strong>Never share your secret key or recovery phrase.</strong> No real support person will ask for it.</li>
  <li><strong>Check the network before you send.</strong> USDC exists on many blockchains. Sending it on the wrong one can lose it.</li>
  <li><strong>Send a small test first.</strong> One dollar, then the rest.</li>
  <li><strong>Read what you sign.</strong> If an app can’t tell you in plain words what a transaction does, close it.</li>
  <li><strong>Walk away from guaranteed returns.</strong> Nobody honest offers them.</li>
</ol>

<h2>How Ownback handles this for you</h2>
<p>You sign in with Google and a wallet is made for you, so there’s no phrase to write down. That makes your Google account the key: turn on two-step verification before you add money. You hold USDC, and network fees can be paid from it.</p>
<p>What we can’t do is undo a transaction or recover money you send to the wrong place.</p>`,
    faqs: [
      ['Do I need to buy Bitcoin to buy tokenized stocks?', 'No. You need USDC, a digital dollar. Bitcoin isn’t involved.'],
      ['What is USDC in simple terms?', 'USDC is a digital token meant to be worth one US dollar. A company called Circle issues it and says it holds cash and similar reserves for each one.'],
      ['Can I lose money even if I don’t trade?', 'Yes, through scams, sending to the wrong address, or losing your sign-in. USDC itself has also briefly dropped below $1, in March 2023.'],
      ['Is crypto legal where I live?', 'It depends on your country, and rules change. Check your financial regulator’s website before you buy anything.'],
    ],
    sources: [['Circle: USDC', 'https://www.circle.com/usdc'], ['Circle: the March 2023 reserve statement', 'https://www.circle.com/pressroom/3-3-billion-of-usdc-reserve-risk-removed-dollar-de-peg-closes'], ['The Block: USDC’s price after the bank failure', 'https://www.theblock.co/post/218993/usdc-and-dai-remain-at-about-0-90-following-circles-disclosure-of-funds-at-svb']],
    next: ['/learn/tokenized-stocks', '/learn/are-tokenized-stocks-safe'],
  },
  {
    ...D, path: '/learn/are-tokenized-stocks-safe', file: 'learn/are-tokenized-stocks-safe.html', short: 'Are tokenized stocks safe?',
    teaser: 'Seven things that can go wrong, how likely each is, and what you can do.',
    title: 'Are tokenized stocks safe, legal and legit? The risks, plainly',
    description: 'Tokenized stocks from known issuers are backed by real shares, but you can still lose money. Seven risks, what happens if an issuer fails, and a checklist.',
    h1: 'Are tokenized stocks safe?',
    lede: 'The well-known ones are real products backed by real shares. They still carry every risk of owning stocks, plus several that a normal broker account doesn’t have.',
    body: `
<h2>What can go wrong</h2>
<dl class="terms">
  <div><dt>The share price falls</dt><dd>The most likely way to lose money, and no technology changes it. A token of a falling stock falls too.</dd></div>
  <div><dt>You pay too much to get in or out</dt><dd>Very common in small pools. On ${checkedLabel} we looked at ${total} tokens on Solana. Only ${data.assets.length} had enough money in their public pools to buy $50 for under 5% in costs. <a href="/stocks">See which ones.</a></dd></div>
  <div><dt>The token drifts from the share</dt><dd>Mostly at night, at weekends and in thin pools. On ${pricedLabel} the largest gap we saw in a thin pool was ${maxGap(tiers.thin).toFixed(1)}%.</dd></div>
  <div><dt>You lose access, or sign something bad</dt><dd>Phishing and fake apps cause many crypto losses. A signed transaction can’t be reversed.</dd></div>
  <div><dt>The rules change</dt><dd>A country can restrict these tokens, or an issuer can stop serving it. You might have to sell at a bad time.</dd></div>
  <div><dt>The code has a bug</dt><dd>Tokens and exchanges run on software. Reviews help, but they don’t prove it’s perfect.</dd></div>
  <div><dt>The issuer fails</dt><dd>Unlikely, but serious. See below.</dd></div>
</dl>

<h2>What happens if the issuer goes bankrupt?</h2>
<p>Both big issuers have planned for it. The shares sit in separate accounts, and an independent “security agent” can take control, sell them and pay token holders.</p>
<p>That’s a good design, but as far as we know neither issuer’s plan has been tested by a real failure. Expect delays, legal costs, and possibly less than the full price. A broker account in many countries comes with an investor protection scheme. These tokens don’t.</p>

<h2>What happens if Ownback disappears?</h2>
<p>Your tokens don’t disappear with us. They’re on Solana in your own wallet, not on our balance sheet. But you would need another way to reach that wallet, so for larger amounts, use the app’s Send button to move tokens to a wallet you control yourself.</p>

<h2>Are they legal?</h2>
<p>It depends where you live. xStocks are issued from Jersey under a prospectus approved in Liechtenstein, which licensed firms can use across the European Economic Area. They’re not offered to residents of ${NOT_FOR}. Ondo bars the US and Canada, and accepts only professional investors in places including the UK, the EEA, Brazil, Hong Kong and Singapore.</p>
<p>Being allowed to buy isn’t the end of it: you may owe tax, or need to report foreign assets. Ask a local adviser.</p>

<h2>A checklist before you buy</h2>
<ol>
  <li>Can people in my country buy this token?</li>
  <li>Who issued it, and does the token’s address match the issuer’s own list?</li>
  <li>How big is the pool? We’re wary under $10,000.</li>
  <li>What’s the total cost in dollars, both to buy and to sell again?</li>
  <li>Could I lose all of this money and still pay my bills?</li>
</ol>

<h2>When to stay away</h2>
<p>Don’t buy tokenized stocks with money you’ll need within a few years, with borrowed money, or because someone online promised a return. If you already have a cheap, regulated broker, that’s the safer place for most of your savings.</p>`,
    faqs: [
      ['Are tokenized stocks legit?', 'Those from established issuers such as xStocks and Ondo are backed by real shares held with custodians. Many copycat tokens have nothing behind them, so check the token’s address on the issuer’s website.'],
      ['Can a tokenized stock go to zero?', 'Yes, if the company fails. It could also lose value if the issuer failed and the shares couldn’t be sold at a fair price.'],
      ['Are tokenized stocks insured?', 'Not by bank deposit insurance or a stockbroker compensation scheme. Token holders rely on the shares held for them and the security agent.'],
      ['Are tokenized stocks legal?', `In some countries. xStocks isn’t offered to residents of ${NOT_FOR}, and Ondo has its own restrictions. Local tax and foreign-investment rules still apply.`],
    ],
    sources: [SRC.xlegal, SRC.xfaq, SRC.xhome, SRC.oelig, SRC.otrust, SRC.ours],
    next: ['/learn/how-to-buy-tokenized-stocks', '/learn/xstocks-vs-ondo'],
  },
  {
    ...D, path: '/learn/how-to-buy-tokenized-stocks', file: 'learn/how-to-buy-tokenized-stocks.html', short: 'How to buy tokenized stocks',
    teaser: 'Three places to buy, the steps for a small first purchase, and the mistakes to avoid.',
    title: 'How to buy tokenized stocks: a careful first purchase',
    description: 'How to buy tokenized stocks step by step: check your country, choose where to buy, get USDC, check the cost, then start small. With real measured costs.',
    h1: 'How to buy tokenized stocks',
    lede: 'Check that you’re allowed, get some USDC, pick a token with a big pool, look at the total cost, and make a small first buy. The first time takes about half an hour.',
    body: `
<h2>1. Check your country</h2>
<p>xStocks isn’t offered to residents of ${NOT_FOR}. Ondo has a different list. If you’re not sure, read the issuer’s page, linked at the end of this guide, before you move any money.</p>

<h2>2. Choose where to buy</h2>
<div class="tablewrap"><table>
  <thead><tr><th></th><th>Crypto exchange</th><th>Your own wallet and a swap app</th><th>Ownback</th></tr></thead>
  <tbody>
    <tr><td>Who holds the tokens</td><td>The exchange, until you withdraw</td><td>You</td><td>You, in a wallet made at sign-in</td></tr>
    <tr><td>Identity check</td><td>Yes</td><td>Usually no</td><td>Google sign-in</td></tr>
    <tr><td>Pay from a bank account</td><td>Often</td><td>No</td><td>No, you bring USDC</td></tr>
    <tr><td>You need to manage</td><td>An account</td><td>A recovery phrase, SOL for fees</td><td>Your Google account</td></tr>
    <tr><td>Good for</td><td>Larger trades</td><td>People who know crypto</td><td>Small, regular buys and learning</td></tr>
  </tbody>
</table></div>

<h2>3. Get USDC</h2>
<p>USDC is a digital dollar. Most people buy it on a crypto exchange that serves their country, then send it to their wallet. Your exchange may charge a withdrawal fee, so check it: a $5 fee on a $20 transfer ruins the idea.</p>
<p>Match the network exactly. If your wallet shows a Solana address, choose Solana on the exchange. Send $1 first.</p>

<h2>4. Pick a token people really trade</h2>
<p>Choose from the “easy to trade” part of <a href="/stocks">our measured list</a>. The cost differs more than you’d think. On ${checkedLabel}, a $50 buy cost:</p>
<div class="tablewrap"><table>
  <thead><tr><th>Token</th><th>Cost of a $50 buy</th><th>Pool size</th></tr></thead>
  <tbody>${['NVDAx', 'AAPLx', 'SPYx', 'KOx', 'TSMx'].filter((s) => asset[s]).map((s) => `<tr><td>${asset[s].name} (${s})</td><td>${measured(s)}</td><td>${pool(asset[s].poolUsd)}</td></tr>`).join('')}</tbody>
</table></div>

<h2>5. Make a small first buy</h2>
<p>In <a href="${APP}">Ownback</a>:</p>
<ol>
  <li>Sign in with Google.</li>
  <li>Tap <strong>Add funds</strong> and send USDC to the address shown.</li>
  <li>Open <strong>Markets</strong>, choose a company and enter an amount.</li>
  <li>Read the review screen: the price, the least you’ll receive, and each fee.</li>
  <li>Approve it. If the fees are over your limit, the buy stops and your USDC stays put.</li>
</ol>

<h2>6. Learn how to sell before you buy more</h2>
<p>Sell a little of it back to USDC. You’ll see the full round-trip cost, and you’ll know the way out works.</p>

<h2>Mistakes we’d avoid</h2>
<ul>
  <li><strong>Buying by name.</strong> Anyone can create a token called “Apple”. Use the address from the issuer’s site, or an app that checks it.</li>
  <li><strong>Trading at the weekend for no reason.</strong> The real market is shut and prices are less reliable.</li>
  <li><strong>Lots of tiny buys.</strong> A fixed fee hurts more on $1 than on $20.</li>
  <li><strong>Forgetting tax.</strong> Save the date, amount and price of every buy and sell.</li>
</ul>`,
    faqs: [
      ['What’s the minimum to buy a tokenized stock?', 'It depends on where you buy. In Ownback the smallest buy is $0.10. Going directly to the issuer of xStocks takes at least $5,000 and an identity check.'],
      ['Can I buy tokenized stocks with USDC?', 'Yes. On Solana, USDC is the usual way to pay. You swap it for the stock token and can swap back.'],
      ['Which app is best for buying tokenized stocks?', 'If you want to pay from your bank and trade larger amounts, an exchange that serves your country may suit you better. Ownback is made for small buys into your own wallet, with every fee shown first.'],
      ['How do I know a token is genuine?', 'Compare its address with the one on the issuer’s website. The name and logo prove nothing.'],
    ],
    sources: [SRC.xhome, SRC.xfaq, SRC.oelig, SRC.ours],
    next: ['/stocks', '/learn/buy-us-stocks-from-abroad'],
  },
  {
    ...D, path: '/learn/tokenized-sp500', file: 'learn/tokenized-sp500.html', short: 'Buying the S&P 500 as a token',
    teaser: 'What SPYx is, what it cost us to buy, and when a normal index fund wins.',
    title: 'Tokenized S&P 500: how to buy the index with crypto (SPYx)',
    description: 'SPYx is a token that tracks an S&P 500 fund. What it costs to buy, how it compares with a normal index fund, and when each one makes sense.',
    h1: 'Buying the S&P 500 as a token',
    lede: 'You can buy the S&P 500 with USDC through a token called SPYx. It follows SPY, a fund that holds the 500 or so large US companies in the index.',
    body: `
<h2>Three layers, and what each one is</h2>
<ol>
  <li><strong>The index.</strong> The S&P 500 is a list of about 500 large US companies, weighted by size. You can’t buy a list.</li>
  <li><strong>The fund.</strong> SPY is a fund, run by State Street, that owns the shares on the list. It charges 0.0945% a year, or about 9 cents per $100.</li>
  <li><strong>The token.</strong> SPYx is issued by xStocks, which holds one SPY share for each token.</li>
</ol>
<p>Each layer adds a company you rely on. In return, you can hold it in your own wallet and buy a few dollars’ worth.</p>

<h2>What it cost us</h2>
<div class="tablewrap"><table>
  <thead><tr><th>Token</th><th>Follows</th><th>Cost of a $50 buy</th><th>Pool size</th><th>vs real share</th></tr></thead>
  <tbody>${[['SPYx', 'S&amp;P 500 (SPY)'], ['QQQx', 'Nasdaq-100 (QQQ)']].map(([s, f]) => `<tr><td>${s}</td><td>${f}</td><td>${measured(s)}</td><td>${pool(asset[s].poolUsd)}</td><td>${pct(gap(asset[s]))}</td></tr>`).join('')}</tbody>
</table></div>
<p class="fine">Costs checked ${checkedLabel}, prices ${pricedLabel}. <a href="/stocks">Today’s prices and how we measure</a>.</p>
<p>Look at that SPYx cost. It has the biggest pool on our list, and a $50 buy still cost ${measured('SPYx')} that day, as much as SPY charges in ${Math.round(asset.SPYx.costBps / 9.45)} years. On 24 December the same buy would have cost about $0.45 through public pools, or $0.06 with market makers bidding. The cost moves, so check it each time. If you trade in and out, it will eat your returns.</p>

<h2>Token or normal index fund?</h2>
<div class="tablewrap"><table>
  <thead><tr><th>Choose a normal fund if</th><th>Choose the token if</th></tr></thead>
  <tbody>
    <tr><td>You have a low-cost broker or a pension that offers one</td><td>No broker near you sells one at a fair price</td></tr>
    <tr><td>You invest a set amount each month for years</td><td>You already hold USDC and want some of it in stocks</td></tr>
    <tr><td>You want investor protection and simple tax papers</td><td>You want to hold it in your own wallet</td></tr>
  </tbody>
</table></div>
<p>For most long-term savers with access to a good broker, the normal fund is cheaper and safer. We’d rather say that than sell you a token.</p>

<h2>What an index can and can’t do</h2>
<p>An index spreads your money, so one company’s collapse won’t ruin you. It doesn’t protect you from a falling market: the S&P 500 lost more than half its value between 2007 and 2009, and took years to recover. It’s also US-only and leans heavily on a few giant technology companies.</p>`,
    faqs: [
      ['Can I buy the S&P 500 with crypto?', 'Yes. SPYx is a token on Solana that follows SPY, an S&P 500 fund, and you can buy it with USDC. It isn’t available everywhere, so check your country first.'],
      ['Is SPYx the same as SPY?', 'No. SPY is a fund share. SPYx is a token backed by one. You rely on the issuer as well as the fund, and you get no vote.'],
      ['Does SPYx pay dividends?', 'Not in cash. Dividends from the fund are reinvested, after tax, so your token balance grows slightly.'],
      ['What is QQQx?', 'A token that follows QQQ, a fund of about 100 large companies listed on the Nasdaq. It leans more towards technology than the S&P 500.'],
    ],
    sources: [['State Street: SPY', 'https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy'], ['Invesco: QQQ', 'https://www.invesco.com/qqq-etf/en/home.html'], SRC.xfaq, SRC.xdiv, SRC.ours],
    next: ['/learn/tokenized-gold', '/stocks'],
  },
  {
    ...D, path: '/learn/tokenized-gold', file: 'learn/tokenized-gold.html', short: 'Buying gold as a token',
    teaser: 'XAUT, PAXG and GLDx compared, and when a gold coin is better.',
    title: 'Tokenized gold: XAUT vs PAXG vs GLDx, and how to buy it',
    description: 'Three ways to buy gold with USDC. PAXG and XAUT stand for bars in a vault, GLDx follows a gold fund. How they differ, what they cost, and the risks.',
    h1: 'Buying gold as a token',
    lede: 'Tokenized gold comes in two kinds. PAXG and XAUT stand for gold bars in a vault. GLDx follows a gold fund on the US stock market. All three move with the gold price.',
    body: `
<h2>The three compared</h2>
<div class="tablewrap"><table>
  <thead><tr><th></th><th>PAXG</th><th>XAUT</th><th>GLDx</th></tr></thead>
  <tbody>
    <tr><td>What it stands for</td><td>One troy ounce in a London Good Delivery bar</td><td>One troy ounce in a Swiss vault</td><td>One share of GLD, a gold fund</td></tr>
    <tr><td>Issuer</td><td>Paxos, a US national trust company</td><td>Tether</td><td>xStocks</td></tr>
    <tr><td>Yearly cost</td><td>No storage fee, says Paxos</td><td>No storage fee reported</td><td>The fund charges 0.40% a year</td></tr>
    <tr><td>Can you get the metal?</td><td>For very large holdings</td><td>In full bars, about 430 ounces</td><td>No</td></tr>
    <tr><td>In Ownback</td><td>No</td><td>No</td><td>Yes</td></tr>
  </tbody>
</table></div>
<p class="fine">XAUT details come from third-party data pages, because Tether’s own page wouldn’t load for us. Check with Tether before you rely on them.</p>

<h2>XAUT or PAXG?</h2>
<p>For holding gold over years, both are closer to the metal than GLDx, and neither takes a yearly fee. PAXG is overseen by a US federal banking regulator, and you can look up the bar behind your tokens. XAUT is often the easier one to find on exchanges outside the US. For most people, the deciding question is which one your exchange sells at the lowest cost.</p>

<h2>Where GLDx fits</h2>
<p>GLDx is handy if you already hold tokenized stocks on Solana and want some gold beside them. When we checked on ${checkedLabel}, a $50 buy cost ${costUsd(asset.GLDx.costBps)}, among the cheapest on <a href="/stocks">our whole list</a>. The fund’s 0.40% a year adds up if you hold it for long.</p>
<p>Ownback uses GLDx for the raw-materials part of a receipt. Buy a phone, and a little of what you save goes to the gold inside phones.</p>

<h2>When a coin or a gold fund is better</h2>
<ul>
  <li><strong>You worry about banks and computers failing.</strong> A token doesn’t help there. Physical gold does, if you can store it safely.</li>
  <li><strong>You have a broker.</strong> A gold fund bought directly skips one layer of risk.</li>
  <li><strong>Your local jeweller or bank sells at a fair price.</strong> Compare the markup on small coins with the cost of a token.</li>
</ul>

<h2>What gold does and doesn’t do</h2>
<p>Gold pays no interest or dividends. People hold it because it often behaves differently from shares, and because no government can print it. It can also fall for years: it lost over 40% between 2011 and 2015. Keep it a small part of what you own.</p>`,
    faqs: [
      ['What is tokenized gold?', 'A token on a blockchain that stands for gold. Some stand for an ounce in a vault, like PAXG and XAUT. Others, like GLDx, follow a gold fund.'],
      ['Which is better, XAUT or PAXG?', 'They’re close. PAXG has US federal oversight and lets you look up your bar. XAUT may be easier to find on exchanges outside the US. Compare the total cost where you’d buy.'],
      ['Can I buy gold with USDC?', 'Yes. PAXG and XAUT trade against stablecoins on many exchanges, and GLDx can be swapped for USDC on Solana.'],
      ['Can I turn tokenized gold into real gold?', 'With PAXG and XAUT, only in large amounts and after identity checks. GLDx can’t be turned into metal.'],
    ],
    sources: [['Paxos: Pax Gold', 'https://www.paxos.com/pax-gold'], ['State Street: GLD', 'https://www.ssga.com/us/en/intermediary/etfs/spdr-gold-shares-gld'], ['RWA.xyz: Tether Gold', 'https://app.rwa.xyz/assets/tether-gold'], SRC.ours],
    next: ['/learn/tokenized-sp500', '/stocks'],
  },
  {
    ...D, path: '/learn/xstocks-vs-ondo', file: 'learn/xstocks-vs-ondo.html', short: 'xStocks vs Ondo',
    teaser: 'The two big issuers side by side, with what we could really buy on Solana.',
    title: 'xStocks vs Ondo stocks: dividends, fees, access and liquidity',
    description: 'xStocks and Ondo both back tokens with real shares. Who can use each, how dividends and fees work, and what a $50 buy of each really got us on Solana.',
    h1: 'xStocks vs Ondo: which tokenized stocks are better?',
    lede: 'Both hold a real share for each token, and both reinvest dividends. The differences that matter are who may buy, where the money is, and whether you trade with other people or with the issuer.',
    body: `
<h2>Side by side</h2>
<div class="tablewrap"><table>
  <thead><tr><th></th><th>xStocks</th><th>Ondo Stocks</th></tr></thead>
  <tbody>
    <tr><td>Token names</td><td>End in x: AAPLx</td><td>End in on: AAPLon</td></tr>
    <tr><td>Issuer</td><td>Backed Assets (JE) Limited, Jersey</td><td>Ondo Global Markets (BVI) Limited</td></tr>
    <tr><td>Not available in</td><td>US, UK, Canada, Australia, sanctioned countries</td><td>US, Canada and a list of sanctioned or high-risk countries</td></tr>
    <tr><td>Professionals only in</td><td>–</td><td>UK, EEA, Brazil, Hong Kong, Singapore, Malaysia. Switzerland: institutions only</td></tr>
    <tr><td>Dividends</td><td>Reinvested; balance grows</td><td>Reinvested after withholding tax, usually 30% on US companies</td></tr>
    <tr><td>Issuer’s own fee</td><td>Set per product; $5,000 minimum to deal directly</td><td>None to create, 0.05% to redeem, plus a possible price difference</td></tr>
    <tr><td>Issuer open</td><td>24 hours, 5 days a week</td><td>24 hours, 5 days a week; some tokens at weekends</td></tr>
    <tr><td>If the issuer fails</td><td>Security agent sells the shares and pays holders</td><td>Security agent (Ankura Trust) does the same; extra collateral on top</td></tr>
    <tr><td>Voting</td><td>No</td><td>No</td></tr>
  </tbody>
</table></div>

<h2>What $50 buys on Solana</h2>
<p>We asked Jupiter for the price of a $50 buy in two ways. The first uses only public pools, where anyone’s tokens and dollars sit. The second lets professional traders, called market makers, bid for the order too. The table shows how much stock you’d get.</p>
<div class="tablewrap"><table class="fit">
  <thead><tr><th>$50 of</th><th>Token</th><th>Public pools only</th><th>With market makers</th></tr></thead>
  <tbody>${PAIRS.map(([n, x, xp, xb, o, op, ob]) => `<tr><th scope="rowgroup" rowspan="2">${n}</th><td>${x}</td><td>$${xp}</td><td>$${xb}</td></tr><tr><td class="sub">${o}</td><td>$${op}</td><td>$${ob}</td></tr>`).join('')}</tbody>
</table></div>
<p class="fine">One measurement, 24 Dec 2026, after the US market closed. Quotes only: we didn’t place these orders. Values use the real share price and leave out network fees.</p>
<p>Two lessons. xStocks have real money in public pools, so an ordinary swap works. Ondo’s pools on Solana are often close to empty: $50 of AAPLon through pools alone would have got you about $14 of stock. With market makers bidding, the same order got nearly full value.</p>
<p>So with Ondo tokens, the app you use matters. If a quote looks bad, don’t accept it. Try another app, or wait until the US market opens.</p>

<h2>Which should you choose?</h2>
<ul>
  <li><strong>Small amounts from your own Solana wallet:</strong> the xStocks near the top of <a href="/stocks">our list</a> are the simplest. Their pools give a fair price without help.</li>
  <li><strong>Larger amounts, and Ondo accepts you:</strong> compare a direct Ondo quote with an xStocks quote for the same amount.</li>
  <li><strong>You live in the US or Canada:</strong> neither.</li>
</ul>
<p>Ownback lists xStocks first, and an Ondo token where a company has no xStock. You see the cost before you approve. We aren’t paid by either.</p>`,
    faqs: [
      ['Are xStocks and Ondo stocks backed by real shares?', 'Yes, according to both issuers. Each token is matched by a share held with a custodian or broker, with an independent security agent to act for holders if the issuer fails.'],
      ['Does Ondo pay dividends?', 'Not in cash. Ondo reinvests dividends after withholding tax, which is usually 30% for US companies, so each token stands for slightly more of the share over time.'],
      ['Can I use xStocks in Europe?', 'xStocks has a prospectus that licensed firms can use across the European Economic Area. It isn’t available in the UK. Ondo accepts only professional investors in both.'],
      ['What’s the difference between AAPLx and AAPLon?', 'Both follow Apple. AAPLx is issued by xStocks and AAPLon by Ondo. They trade separately, so the cost of buying each can be very different.'],
    ],
    sources: [SRC.xfaq, SRC.xlegal, SRC.xhome, SRC.oelig, SRC.ofees, SRC.otrust, SRC.ohours, SRC.ours],
    next: ['/stocks', '/learn/are-tokenized-stocks-safe'],
  },
  {
    ...D, path: '/learn/buy-us-stocks-from-abroad', file: 'learn/buy-us-stocks-from-abroad.html', short: 'Buying US stocks from another country',
    teaser: 'Local broker, global broker or tokens: how to choose, and the US taxes to know about.',
    title: 'How to buy US stocks from outside the US: 3 ways compared',
    description: 'Local broker, international broker, or tokenized stocks: how to buy US stocks from another country, what each costs, and the US taxes people miss.',
    h1: 'How to buy US stocks from outside the US',
    lede: 'You have three routes: a broker in your country, an international broker, or tokenized stocks. If a good broker accepts you, start there. Tokens are for when one doesn’t, or when you want to begin with a few dollars.',
    body: `
<h2>The three routes</h2>
<div class="tablewrap"><table>
  <thead><tr><th></th><th>Broker in your country</th><th>International broker</th><th>Tokenized stocks</th></tr></thead>
  <tbody>
    <tr><td>You own</td><td>The share, or a share held for you</td><td>The share, held for you</td><td>A token backed by the share</td></tr>
    <tr><td>Protection</td><td>Your country’s rules</td><td>The broker’s home country’s rules</td><td>The issuer’s legal terms</td></tr>
    <tr><td>Setup</td><td>Identity check, sometimes days</td><td>Identity check and tax form</td><td>Minutes, once you have USDC</td></tr>
    <tr><td>Watch for</td><td>Currency exchange markup</td><td>Transfer fees and minimums</td><td>Pool size, and whether you’re allowed</td></tr>
    <tr><td>Best for</td><td>Most people</td><td>Larger or long-term investing</td><td>Small amounts, and people who already use USDC</td></tr>
  </tbody>
</table></div>

<h2>Costs people miss</h2>
<ul>
  <li><strong>Currency exchange.</strong> “Zero commission” brokers often earn on the exchange rate. Compare the rate you’re offered with the one on a search engine.</li>
  <li><strong>Moving the money.</strong> A bank’s international transfer fee can be more than a year of investing costs on a small sum.</li>
  <li><strong>Getting out.</strong> Check the cost to sell and bring the money home, not only the cost to buy.</li>
  <li><strong>For tokens, the spread.</strong> It ran from ${cost(Math.min(...tiers.easy.map((a) => a.costBps)))} to ${cost(Math.max(...data.assets.map((a) => a.costBps)))} on the tokens that passed <a href="/stocks">our check</a>, and it can be far higher on those that didn’t.</li>
</ul>

<h2>Two US taxes that reach you abroad</h2>
<p><strong>Dividends.</strong> The US normally keeps 30% of dividends paid to foreign investors. A tax treaty with your country can lower that. Brokers ask you to sign a form called W-8BEN to claim it. With tokens, tax is taken before the dividend is reinvested, and you can’t claim your own treaty rate.</p>
<p><strong>Estate tax.</strong> If a non-resident who isn’t a US citizen dies holding US assets worth more than $60,000, their family may have to file a US estate tax return. Shares in US companies generally count. How tokens are treated is less clear. If you’re near that number, talk to a professional.</p>
<p>Your own country will usually tax gains too, and may limit how much money you can send abroad each year.</p>

<h2>Questions to ask before you choose</h2>
<ol>
  <li>Is this broker or token allowed to serve people in my country? Check your regulator’s website.</li>
  <li>What would $100 cost me to put in, buy, sell and take out?</li>
  <li>Who holds the shares, and what happens if they fail?</li>
  <li>What will I need for my tax return?</li>
</ol>

<h2>Where Ownback fits</h2>
<p>Ownback is the third route. It isn’t available to residents of ${NOT_FOR}. It suits you if you want to start small, hold USDC already, or like the idea of owning a bit of the companies you buy from. It doesn’t suit someone moving their life savings.</p>
<p>We don’t publish advice for single countries yet. The rules differ, and we’d want a local lawyer to check each page first.</p>`,
    faqs: [
      ['Can foreigners buy US stocks?', 'Yes. The US allows non-residents to own shares. The limits usually come from brokers, which choose the countries they serve, and from your own country’s rules on sending money abroad.'],
      ['Can I buy US stocks without a US bank account?', 'Yes. Local and international brokers accept transfers from abroad. Tokenized stocks are bought with USDC, so no bank account is involved in the purchase itself.'],
      ['What is the smallest amount I can invest?', 'It depends on the broker. Many sell fractions of a share. In Ownback the smallest buy is $0.10, though fees take a bigger share of very small buys.'],
      ['Do I pay US tax on my profits?', 'Non-residents usually don’t pay US tax on gains from selling shares, but dividends are taxed at up to 30%. Your own country’s taxes still apply.'],
    ],
    sources: [['IRS: tax withheld from foreign persons', 'https://www.irs.gov/individuals/international-taxpayers/nra-withholding'], ['IRS: Form W-8BEN', 'https://www.irs.gov/forms-pubs/about-form-w-8-ben'], ['IRS: estate tax for non-residents', 'https://www.irs.gov/individuals/international-taxpayers/some-nonresidents-with-us-assets-must-file-estate-tax-returns'], SRC.xhome, SRC.ours],
    next: ['/learn/how-to-buy-tokenized-stocks', '/learn/tokenized-sp500'],
  },
];

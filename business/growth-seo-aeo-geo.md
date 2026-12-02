# Ownback · Findability report (SEO, AEO, GEO, agents)

Checked **2 Dec 2026** against the code in this repo and the live sites (`www.ownback.tech`, `app.ownback.tech`). Scores are my own rubric from what the pages serve. There's no Search Console, Ahrefs or traffic data behind them, so treat them as a baseline to re-score after the fixes. Keyword volumes aren't measured either; check them in Google Keyword Planner or Ahrefs before you write long pages.

Copy-paste listing pack: [listing-kit.md](listing-kit.md).

---

## 1 · Scores

| | Now | After fixes 1–8 | What drags it down |
|---|---|---|---|
| **SEO** (Google, Bing) | **42 / 100** | ~75 | The app's site URL setting is broken, so its canonical, sitemap, robots and share URLs all point to a non-existent address. The landing has no sitemap, no canonical and no structured data. Public content is split across two hosts |
| **AEO** (featured snippets, "People also ask", voice) | **38 / 100** | ~70 | The landing's FAQ has no FAQ schema. Few pages answer a question in their heading. Only `/how-it-works` has HowTo and FAQ schema, and it sits on the app host with the broken canonical |
| **GEO** (ChatGPT, Perplexity, Claude, Gemini citing you) | **22 / 100** | ~55 | No `llms.txt` on the landing. Almost no third-party pages describe Ownback (Crunchbase, directories, articles). The name sits next to a well-known company, **OwnBackup** (Salesforce backup), which models can confuse it with |

### How each score was built

**SEO 42.** Crawlable with sensible robots (+). Titles and meta descriptions present (+). Fast static landing with WebP images (+). App canonical, sitemap and robots broken (−25). No landing sitemap or canonical; `og:url` says `ownback.tech` but the page is served from `www` (−10). Render-blocking Google Fonts on the landing (−5). Most landing text is animation captions, not indexable answers (−8). Title carries the brand only, no search term (−5). App home `/` renders on the client, so crawlers see a title and an empty shell (−5).

**AEO 38.** Clear one-line definition in the hero (+). Four real FAQs on the landing (+). HowTo and FAQPage schema on `/how-it-works` (+). Those FAQs aren't marked up on the landing (−15). No question-shaped pages ("What is a stock-back app?", "Can I buy Apple shares with USDC?") (−20). No comparison pages (Ownback vs Stash Stock-Back, vs round-ups) (−15). The app-host schema points to the wrong URL (−12).

**GEO 22.** robots lets AI crawlers in (+). The app host serves no `llms.txt`: unknown paths return the app shell with status 200 and noindex. The landing returns 404 (−20). Few independent sources: Product Hunt and the ETHGlobal showcase only (−25). No entity records (Crunchbase, LinkedIn page, GitHub org README) (−15). Name collision with OwnBackup, with no disambiguation anywhere (−10). Strong citable facts exist (the $8,250 → $38,000 Apple story, the 70/20/10 split, "nothing buys without your signature") but live only inside an animation (−8).

---

## 2 · Fixes, in order

| # | Fix | Where | Who |
|---|---|---|---|
| 1 | **Set `NEXT_PUBLIC_SITE_URL` to exactly `https://app.ownback.tech`** on the Vercel frontend project, then redeploy. Today it holds `https://frontend-beige-delta-bppn1t6ufd.vercel.app,https://app.ownback.tech`. Every canonical, sitemap `<loc>`, robots `Host`/`Sitemap`, OG URL and JSON-LD `@id` is built from it ([frontend/lib/site.ts](../frontend/lib/site.ts)). Check with `curl -s https://app.ownback.tech/sitemap.xml` | Vercel settings | You |
| 2 | Make `siteUrl()` reject a value with a comma or that isn't a single URL, so this can't happen silently again | [frontend/lib/site.ts:3](../frontend/lib/site.ts) | Code |
| 3 | Pick one landing host. `ownback.tech` redirects (308) to `www.ownback.tech`, while `og:url` and every listing use `ownback.tech`. Either make the apex primary in Vercel, or add `<link rel="canonical" href="https://www.ownback.tech/">` and change `og:url` to match | Vercel domains, [site/public/index.html](../site/public/index.html) | You + code |
| 4 | On the landing, add JSON-LD (Organization with `sameAs` links to X, YouTube, GitHub and Product Hunt; WebSite; WebApplication; FAQPage for the four FAQs), `sitemap.xml` and `llms.txt` | `site/public/` | Code |
| 5 | Put a search term in the landing title, e.g. `Ownback · Stock-back app: own shares in the companies you buy from` (60 chars) | [site/public/index.html:6](../site/public/index.html) | Code |
| 6 | Serve `llms.txt` on the app host as a real file, so it stops falling through to the app shell | `frontend/public/llms.txt` | Code |
| 7 | Self-host the landing fonts (the app already does, via `@fontsource`) | `site/public/` | Code |
| 8 | Add both sites to **Google Search Console** and **Bing Webmaster Tools** (Bing feeds ChatGPT search and Copilot), submit the sitemaps, and turn on IndexNow in Bing | Browser | You |
| 9 | Add one line wherever there's an "About": *"Ownback is a consumer app for owning shares in what you buy. Not related to OwnBackup."* | Listings, `llms.txt`, Crunchbase | You + code |
| 10 | Long term: move `/how-it-works`, `/risks` and `/terms` onto `www.ownback.tech`, so one host collects all the links | Next.js → site | Code |

Fixes 2 and 4–7 are small code changes; 1, 3, 8 and 9 need your accounts.

---

## 3 · Keywords

Ownback is positioned as a borderless onchain app, so targets are global and in English, with no country pages. Don't target the US; the shares aren't offered there.

### Product terms (people already looking for this; low volume, easy to win)

| Keyword | Page that should rank |
|---|---|
| stock back app · stockback app | Landing |
| invest while you shop · shop and invest app | Landing |
| get shares when you shop · earn stock from purchases | Landing, How it works |
| Stash Stock-Back alternative · Acorns alternative · Bumped alternative | One comparison page per competitor |
| buy tokenized Apple stock · AAPLx · xStocks app | `/learn/tokenized-stocks` |
| USDC savings jar · stablecoin savings app | Landing FAQ |
| receipt scanner that invests | How it works |

### Trending (late 2026; ride the wave with timely posts)

- **Tokenized stocks / xStocks / RWA.** Lots of new searchers and few plain-language explainers.
- **Stablecoins and USDC for savings,** and **Circle's Arc** launch.
- **Agentic payments and x402.** A developer audience; see section 5.
- **Private AI / TEE inference** (0G). Good for Hashnode and Hacker News posts, not end users.
- **"What if I'd bought the stock instead"** posts and calculators. They spread whenever a stock jumps (NVDA, AAPL earnings).

### Generic (top of funnel; brings new people in)

- "what if I invested in Apple instead of buying an iPhone" → build this as a **calculator page**. It's the strongest single page you could make: it's the founder story, it's shareable, and answer engines love a number.
- "who makes the chips in the iPhone" · "companies behind the iPhone" · "who owns [brand]" → **programmatic "Who's behind [product]" pages** generated from the product graph you already have (`database/registry`, `product-graph.json`). Each page: maker, suppliers, materials, which are tokenized, a "start owning it" button. Publish only rows the registry marks verified.
- "how to invest small amounts" · "investing for students" · "onchain savings app" · "what is a tokenized stock" · "what is USDC".

**Avoid:** anything framed as getting around a country's investment or currency rules. It invites regulatory attention. Have a lawyer read any page that names a country before it goes live.

---

## 4 · GEO: getting answer engines to name Ownback

Answer engines repeat what many independent pages say in the same words. So:

1. **One description everywhere.** Use the "Medium" block from [listing-kit.md](listing-kit.md) word for word on Crunchbase, LinkedIn, GitHub, Product Hunt and every directory.
2. **Entity records:** Crunchbase, a LinkedIn company page, a public GitHub org with a README, and the X and YouTube bios. Link them all from the landing's `sameAs`.
3. **`llms.txt`** on both hosts: what Ownback is, who it's for, who can't use it, how it works in five lines, links to How it works, Risks and the on-chain proof.
4. **Citable facts on real pages, not only inside the animation:** the $8,250 → $38,000 story, the 70/20/10 split, "nothing buys without your signature", the vault address.
5. **Third-party mentions,** in this order: Hacker News (Show HN), Reddit (`socials/reddit-posts.md`), Hashnode or dev.to build posts, YouTube (transcripts get indexed), directories.
6. **Check monthly:** ask ChatGPT, Perplexity, Claude and Gemini "best stock-back app outside the US" and "app that invests a share of my purchases". Write down whether Ownback appears and which sources they cite, then get onto those sources.

---

## 5 · x402: can agents find and pay our servers?

**Short answer:** yes, for a read-only data API. Not for buying shares.

**Where x402 doesn't fit: the buy flow.** Every buy needs the user's own signature (D29), and "jars never buy without the user signing" is a hard rule ([AI_BUILD.md](../docs/AI_BUILD.md)). An agent paying our server to buy shares would break that rule and look like a brokerage. Keep x402 away from user money.

**Where it fits: "who's behind this product" as a paid API.** You already have something agents would pay a cent for: product → maker, suppliers, raw materials, and which of them are tokenized and buyable. That's the jury, judge and resolver pipeline plus the `product_analyses` cache.

| Piece | What |
|---|---|
| Endpoint | `GET /x402/v1/behind?q=iPhone 17 Pro` → `{ maker, suppliers[], materials[], tickers[], tokenized: { mint, buyable }[] }`. Facts only, no advice |
| Price | About $0.01 USDC per call when the answer is cached; more, or refused, on a cache miss, since every miss costs three private 0G model calls |
| Payment | USDC on Base or Solana through a standard x402 facilitator. I couldn't confirm x402 support on Arc; check before promising it |
| Discovery | List it with the facilitator's discovery service (Coinbase's x402 "Bazaar"), add a free **MCP server** wrapping the same call, publish `openapi.json`, and list the MCP in MCP directories (the official MCP registry, Smithery, Product Hunt's MCP search) |
| Rules | New route, new env names and error codes: per [AI_BUILD.md](../docs/AI_BUILD.md) these go into `backend/api-contract.md` and `packages/shared` first. Never return user data. Rate-limit cache misses. Answers come only from verified registry rows |

This also opens a B2B story for grants (Circle, Solana, 0G) and for G2-type listings later.

---

## 6 · AI automation and the invoice pipeline

### What I found

- **Receipt reading works.** It's async, with real steps (D30): 0G vision read, then convert, understand, a jury of three private models, judge, resolve, split. See [backend/ai-spec.md](../backend/ai-spec.md) and `backend/src/lib/og/`.
- **The Gmail invoice pipeline is a shell.** In [backend/src/routes/activity.ts](../backend/src/routes/activity.ts):
  - `/gmail/connect` builds an OAuth URL with no `redirect_uri` (Google rejects it) and no `state` (needed against login CSRF).
  - `/gmail/callback` just redirects without exchanging the code.
  - `/gmail/scan` only flips a status.
  - `/gmail/invoices/match` returns no purchases.
  - The cron job `/jobs/gmail/scan` returns `scanned: 0` ([backend/src/routes/jobs.ts:88](../backend/src/routes/jobs.ts)).
  - The `read_invoice` job is defined but never called.
- The landing and the listing copy both say "let Gmail find it". I've taken that out of [listing-kit.md](listing-kit.md). **The landing still says it** (step 01 in How it works); change it or ship Gmail.

### What to do

1. **Start with a forwarding address, not Gmail OAuth.** `gmail.readonly` is a Google *restricted* scope: public apps need Google's verification plus a paid third-party security assessment (CASA), which takes weeks. A per-user address like `r-<token>@in.ownback.tech`, fed by an inbound-email webhook, works with any mail provider and needs no Google review. Users can set an auto-forward filter for shop emails. Parse the email, then throw the body away (the docs/06 privacy rule).
2. **Shop parsers before the model.** The biggest shops (Amazon, Apple, Uber, food delivery, and whichever shops show up most in users' receipts) send templated emails. A fixed parser per shop gets the total, items and date with no model call (instant and free) and leaves `read_invoice` (glm-5.3) for everything else.
3. **Finish Gmail OAuth only after (1) is live:** add `redirect_uri` and a signed `state`, exchange the code, store the refresh token encrypted (`TOKEN_ENC_KEY`), query only shop senders, and run the security assessment.
4. **Every line of a basket, not just the biggest.** The jury runs only on the largest line today. A grocery order (Coke, Lay's) should split across Coca-Cola and PepsiCo. Run each line through the `product_analyses` cache first and call the jury only on a miss.
5. **Skip review when it's safe.** If all three jurors agree and every company resolves to a buyable token, show the split as already confirmed. Ask "Fix the match" only when they disagree.
6. **Warm the cache** with the top 500 products people buy, so most reads never wait on the jury.
7. **Measure it.** Grow the ai-spec test set to 100+ anonymised real receipts. Track match accuracy and p50 per job from `ai_runs`. Fail CI when accuracy drops.
8. **Agents:** the x402 API and MCP server in section 5.

---

## 7 · Listing platforms

Everything to paste, and which site gets what: [listing-kit.md § 4](listing-kit.md#4--where-to-list).

**Can this be automated?** Partly. Every site needs an account you create and sign in to yourself; I can't create accounts or type passwords. Once you're signed in to a site in the browser, I can fill in its form from the kit and stop before **Submit**, so you check it and click. Product Hunt launched on 24 Nov.

---

## 8 · Update, 2 Dec 2026 (after the second round of fixes)

| | 1st check | After round 1 | Now |
|---|---|---|---|
| SEO | 42 | 82 | **100** on this checklist |
| AEO | 38 | 65 | **100** on this checklist |
| GEO | 22 | 56 | **60**: the rest is off-site work (below) |

**What changed:** fonts are self-hosted; the app shell is `noindex`, so `www.ownback.tech` is the one home page; the landing has the story and a guides section; six new pages, each with Article, Breadcrumb and FAQ schema:

- [/what-if](https://www.ownback.tech/what-if): calculator with real year-end prices for 8 brands ([prices](../site/pages/prices.json))
- [/learn/what-is-a-stock-back-app](https://www.ownback.tech/learn/what-is-a-stock-back-app)
- [/learn/tokenized-stocks](https://www.ownback.tech/learn/tokenized-stocks)
- [/learn/whos-behind-your-iphone](https://www.ownback.tech/learn/whos-behind-your-iphone)
- [/compare/ownback-vs-stash-stock-back](https://www.ownback.tech/compare/ownback-vs-stash-stock-back)
- [/compare/ownback-vs-acorns](https://www.ownback.tech/compare/ownback-vs-acorns)

A checklist score of 100 means nothing on the pages is holding them back. Rankings still depend on Google crawling them (submit the sitemaps) and on backlinks.

## 9 · Backlinks, in plain words

A **backlink** is a link to your site from someone else's site. Search engines treat each one as a vote: "this page is worth reading". Votes from well-known sites count more, and the words in the link tell Google what the page is about. AI answer engines work the same way: they repeat what many independent pages say.

**Do we have any?** A few: Product Hunt, the ETHGlobal showcase, the GitHub repo, the X and YouTube profiles, and three Reddit posts. Most social links are marked `nofollow`, which counts less for ranking but still helps people and AI engines find us. To see the real list, open Search Console → Links once the site is verified.

**How to get more:** give people something worth linking to, then show it to them. The `/what-if` calculator and the brand table are built for this: journalists, bloggers and Reddit like a surprising number with a source.

## 10 · Low-hanging fruit (about a day in total)

| # | Do this | Time | Moves |
|---|---|---|---|
| 1 | **Crunchbase** company profile: kit fields, website `https://www.ownback.tech`, add the OwnBackup line | 30 min | GEO (entity) |
| 2 | **LinkedIn** company page: About = the Medium block plus the OwnBackup line | 15 min | GEO (entity) |
| 3 | **GitHub repo** settings: website `https://www.ownback.tech`, description = the One-liner, topics `stock-back`, `tokenized-stocks`, `usdc`, `solana`, `fintech` | 2 min | Backlink, GEO |
| 4 | **X, YouTube, Product Hunt**: website `https://www.ownback.tech`, location "Onchain" | 10 min | Consistency |
| 5 | **Free directories** in one evening: AlternativeTo, SaaSHub, Peerlist, Microlaunch, Uneed, Fazier. Paste from the [listing kit](listing-kit.md); where a site allows extra links, add `/what-if` | 2 h | Backlinks |
| 6 | **Show HN with the calculator**: "Show HN: What your Apple/Tesla/Nike spending would be worth as stock". A tool people can try fits Show HN better than a product page | 30 min + 2 h in comments | Backlinks, traffic |
| 7 | **r/dataisbeautiful**: a chart of the $500-a-year brand table, marked OC, with the source and method in the first comment. Read their rules first | 1 h | Backlinks, traffic |
| 8 | **Ask partners to link**: Arc, 0G, Arkiv, ETHGlobal showcase. Send them the vault address and `/learn/whos-behind-your-iphone` | 30 min | Strong backlinks |
| 9 | **Hashnode post 4** from the kit ("What if you'd bought Apple stock instead of iPhones?"), linking `/what-if` | 2 h | Backlink, GEO |

**Keep the pages fresh:** when prices move a lot (earnings, a big run), update `site/pages/prices.json`, run `pnpm pages` and redeploy. A dated, current number is what gets quoted.

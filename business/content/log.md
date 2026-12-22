# Content log

One row per piece. The fact-check sources for each piece go under its row. Rules: [PLAYBOOK.md](PLAYBOOK.md).

**From 2026-12-03 the engine writes new rows in `~/ownback-jobs/content/log.md`** (outside the repo, where the background job can write; PLAYBOOK D22). This copy stops at 003.

| # | Date | Pillar | Hook | Platforms | Comment ask | Status | Day-3 result |
|---|---|---|---|---|---|---|---|
| 001 | 2026-12-03 | Compounding, shown | "$5 a week. Less than one coffee. It nearly doubled." | YT (IG, X later) | "What tiny habit have you actually kept going for years?" | approved; uploaded Private 2026-12-03, https://youtube.com/shorts/S11P8g5oh6c (make it public in Studio) | — |

Files: `engine/out/five-dollars-a-week/` (video.mp4, captions.srt, meta.json, report.md). Known weak spot, approved anyway: "just the whole market" (an S&P 500 fund is 500 large US companies).
Sources for 001 (fact check 2026-12-03; share prices from Twelve Data):
- ok: SPY close about $227.53 in 2017-01 — https://www.optionsanalysissuite.com/etf/spy/history/2017-01
- ok: SPY close about $739.97 in 2026-12 — https://www.tradingview.com/symbols/AMEX-SPY/
- unclear: $5 a week is less than one coffee — https://pos.toasttab.com/blog/data/coffee-prices
- ok: it nearly doubled ($2,600 put in, $5,054 held) — https://www.fool.com/research/sp-500-annual-returns/
- unclear: an S&P 500 index fund is "just the whole market" — https://www.investing.com/etfs/spdr-s-p-500
- ok: kept as cash, the jar only holds what went in — https://fred.stlouisfed.org/series/APU0000717311
- ok: this was a strong decade for the market — https://www.fool.com/investing/2026/01/10/average-stock-market-return-wall-street-in-2026/
- unclear: plenty of decades aren't strong; past returns don't predict future returns — https://www.fool.com/research/sp-500-annual-returns/
| 002 | 2026-12-03 | Who Did You Pay? | "Starbucks stock vs buying coffee: a weekly latte, both ways" | YT | "Have you ever owned a piece of a shop you buy from?" | uploaded Private, awaiting review (critic: below bar) | — |

Sources for 002 (https://youtube.com/shorts/u4s0GhkjiJA):
- ok: A share is just a small piece of the company (a share = part ownership). — https://www.investor.gov/glossary/glossary_terms/stock
- ok: Part of every drink is profit, and owners own that profit (shareholders have a claim on company profits). — https://investor.starbucks.com/news/financial-releases/news-details/2025/Starbucks-Reports-Q4-and-Full-Fiscal-Year-2025-Results/default.aspx
- ok: Starbucks shares are owned by stockholders and pay dividends (implied by 'price gains only, no dividends'). — https://www.investor.gov/glossary/glossary_terms/stock
- ok: The ride wasn't smooth: long stretches went flat, or fell (SBUX price history). — https://macrotrends.net/stocks/charts/SBUX/starbucks/stock-price-history
- ok: Past returns don't predict future ones. — https://www.investor.gov/glossary/glossary_terms/stock

| 003 | 2026-12-03 | Spent vs. Owned | "Grocery prices vs your paycheck: beef and eggs won, milk lost" | YT | "Which grocery item shocked you most at checkout this year?" | picked in Telegram; uploaded Private, post at 2026-12-03T10:00Z | — |

Sources for 003 (https://youtube.com/shorts/Xg4bNCZc7xc):
- ok: The average US hourly wage: $25.90 in 2016-10, $38.00 in 2026-10 (up 47%). — https://fred.stlouisfed.org/series/CES0500000003
- ok: A pound of ground beef: $3.68 in 2016-10, $6.75 in 2026-10 (up 84%). — https://fred.stlouisfed.org/series/APU0000703112
- ok: A dozen eggs: $1.39 in 2016-10, $2.32 in 2026-10 (up 67%). — https://fred.stlouisfed.org/series/APU0000708111
- ok: A gallon of milk: $3.29 in 2016-10, $4.10 in 2026-10 (up 25%). — https://fred.stlouisfed.org/series/APU0000709112
- ok: A pound of bananas: $0.57 in 2016-10, $0.66 in 2026-10 (up 15%). — https://fred.stlouisfed.org/series/APU0000711211
- ok: A pound of white bread: $1.34 in 2016-10, $1.86 in 2026-10 (up 39%). — https://fred.stlouisfed.org/series/APU0000702111
- ok: A gallon of gas: $2.24 in 2016-10, $4.45 in 2026-10 (up 99%). — https://fred.stlouisfed.org/series/APU000074714
- ok: What $100 bought in 2016 costs $140 in 2026 (US CPI). — https://fred.stlouisfed.org/series/CPIAUCSL

<!-- Example:
| 001 | 2026-12-05 | Spent vs. owned | "$8,250 on Apple. Never owned any." | YT, IG, X | Confession | posted | 2.1x normal |
Sources for 001:
- Apple total return 2015–2025: <url> (checked 2026-12-04)
-->

## After the reset ([RESET.md](RESET.md))

| # | Date | Pillar | Hook | Platforms | Comment ask | Status | Day-3 result |
|---|---|---|---|---|---|---|---|
| R001 | 2026-12-22 | Compounding, shown | "Same $5 a week. One of them ends up with twice as much." | YT, IG, X | "How old were you when you started?" | approved by the owner 2026-12-22; not posted yet. Files: [videos/001-ten-years/](videos/001-ten-years/) | — |

Sources for R001: no outside facts. Every figure is computed from $5 a week at an example rate of 7% a year, compounded weekly (calculation in the video's README); the video says it's an example, not a promise.

# xStocks cross-venue arbitrage & liquidity research

Snapshot **2026-11-23 08:46 UTC** (Monday; US cash market closed, opens 14:30 UTC). 72 xStocks with ≥ $10k 24h volume, 648 venue tickers, 36 live venues, 206 DEX pools, 55 Hyperliquid perp markets.
Re-run anytime: `python3 docs/research/xStocks/fetch.py` (~8 min, public APIs, read-only), or `--score` to re-score saved data.

> Research only, not financial advice. Nothing here places orders. xStocks are not offered to US, UK, Canada or Australia persons.

## TL;DR

1. **Most visible "arbitrage" between venues is a unit mismatch, not mispricing.** xStocks on Solana are Token-2022 mints with a `scaledUiAmount` **multiplier**. Dividends are reinvested and splits are applied by raising it, so 1 raw token = *multiplier* shares. Some venues price the **raw token** (Jupiter/Solana AMMs, Bybit, BloFin, BigONE, LBank). Others price **one share** (Gate, Kraken, Toobit, MEXC on some names). Example: MCDx shows a 2.3% "gap" (Gate 271.35 vs Bybit 277.79), but its multiplier is **1.0212**, so 2.1% of that is units. NFLXx (10:1 split, multiplier 10) shows a 10× gap.
2. **After normalizing to USD per share, real taker arbs were ≤ 40 bp net and ≤ $7 per cycle.** The biggest was MCDX Gate → Jupiter: 39 bp net, best clip about $3.4k, about $6.7 profit. It had closed on the live Gate book five minutes later. Gate is consistently the cheapest venue by 5–25 bp, but its spreads on thin names are wide.
3. **Thin names have no real Solana liquidity.** A $1k Jupiter round trip costs 43 bp on MCDX, 113 bp on KOX, and 70–99% on NFLXx, CSCOx, ABBVx and HDx (asks of 22–219× fair value through dead pools). Gate quotes these fine, per share.
4. **The money is in three structural plays, not taker arb:**
   - **Delta-neutral funding carry:** long xStock spot + short Hyperliquid HIP-3 perp. At the snapshot, shorts received **42.8% APR on NVDA, 30.9% on MU, 27.5% on GOOGL**, and a 5.5% APR floor on most others. Perps trade 5–90 bp over spot off-hours. The long side also keeps the dividends through the multiplier.
   - **LP in calm, fee-rich USDC pools:** AVGOX 1% tier, AAPLX 0.25%, MSFTX 0.25%, MCDX 1%, SPYX 0.01%. Their 7-day fee APR beats the modeled ±10%-range LVR by 15–110 pts.
   - **Be the Solana liquidity for names only Gate trades:** seed a pool for HDx, ABBVx, CSCOx and similar, priced off Gate and hedged on Gate.

## How the numbers were built

| Source | What it gives |
|---|---|
| CoinGecko `/coins/{id}/tickers?depth=true` | Every CEX/DEX ticker: last, bid-ask spread, ±2% depth (`cost_to_move_up/down_usd`), 24h volume, staleness |
| Jupiter `lite-api.jup.ag/swap/v1/quote` | Executable Solana buy and sell at $100 / $1k / $10k (all Solana AMMs aggregated) |
| DexScreener `token-pairs/v1` + Raydium / Orca / Meteora APIs | Every pool: TVL, volume, fee tier, live fee APR (day/week) |
| Hyperliquid `metaAndAssetCtxs` (all HIP-3 dexes) | Perp mark, oracle, hourly funding, OI |
| Solana RPC `getMultipleAccounts` | `scaledUiAmountConfig.multiplier` per mint (the unit fix) |
| Yahoo chart API | Underlying last close, 1-year realized vol |
| Live order books (Gate, MEXC, Bybit) | Spot-check of the top gaps |

**Normalization.** Raw-unit prices are divided by the multiplier. Tickers more than 5% from the live perp mark (or last close) are dropped as dead or bad. Venues of unknown unit are used only when the multiplier is under 1.002.

**Optimal size.** I assume a linear book: impact(s) = 2% · s / depth₂%. Profit is then `s·(g−f) − s²·k`, with `k = 0.01/D_buy + 0.01/D_sell`, which gives **s\* = (g−f)/2k** and **max profit = (g−f)²/4k**. Here g is the gross gap and f the taker fees on both sides. An assert in `fetch.py` checks this closed form.

## Venue matrix (USD per underlying share, bid/ask)

All venues normalized to one share. `·` = not listed or not live. Full table: [data/matrix.csv](data/matrix.csv) (49 tokens × 25 venues).

| Token | Mult. | Perp mark | Mid | Jupiter (Sol) | Bybit | BloFin | BigONE | LBank | Gate | Kraken | MEXC | Toobit | BingX | HL spot |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TSLAX | 1.0000 | 361.88 | 361.50 | 360.87/361.69 | 361.33/361.43 | 360.93/361.77 | 361.07/362.57 | 360.27/361.45 | 361.49/361.53 | 361.72/361.80 | 361.20/361.90 | · | 361.52/361.72 | · |
| HOODX | 1.0000 | 66.25 | 66.11 | 65.93/66.18 | 66.12/66.14 | 66.12/66.20 | 66.03/66.31 | 66.01/66.27 | 66.04/66.08 | 66.14/66.16 | 66.08/66.22 | 66.06/66.14 | 65.87/65.99 | · |
| NVDAX | 1.0017 | 135.78 | 135.32 | 135.35/135.37 | 135.12/135.16 | 135.09/135.27 | 134.89/135.43 | 135.04/135.60 | 135.00/135.08 | 135.35/135.37 | 135.13/136.39 | · | 135.29/135.37 | 135.32/135.40 |
| CRCLX | 1.0000 | 50.704 | 50.47 | 50.41/50.53 | 50.47/50.49 | 50.39/50.53 | 33.61/67.03 | 50.32/50.50 | 50.48/50.52 | 50.52/50.58 | 50.42/50.52 | · | 50.40/50.50 | · |
| COINX | 1.0000 | 107.14 | 106.81 | 106.65/107.03 | 106.59/106.63 | 106.59/106.77 | 106.21/106.65 | 106.47/106.85 | 106.76/106.82 | 106.91/106.93 | 106.73/106.95 | 106.70/106.96 | 106.77/106.89 | · |
| AMZNX | 1.0000 | 255.88 | 255.93 | 255.95/256.40 | 256.10/256.14 | 255.68/255.98 | 255.69/256.77 | 255.35/255.95 | 255.87/255.99 | 256.23/256.27 | 255.84/256.30 | 255.60/256.22 | · | · |
| SPCXX | 1.0000 | 132.25 | 132.07 | 132.00/132.05 | 132.12/132.18 | 132.03/132.09 | 131.77/132.07 | 132.06/132.12 | 132.02/132.12 | 132.28/132.31 | 131.90/132.16 | · | · | · |
| METAX | 1.0029 | 580.48 | 580.20 | 580.23/581.14 | 579.90/579.96 | 579.83/580.56 | 578.43/580.82 | 579.62/581.71 | 579.91/580.23 | 579.95/580.03 | 581.98/582.10 ⚠ | 579.90/580.82 | · | · |
| AAPLX | 1.0038 | 347.03 | 347.14 | 346.90/347.50 | 347.25/347.36 | 347.33/347.57 | 345.70/347.18 | 346.73/347.51 | 346.19/346.27 | 347.11/347.17 | 348.15/348.31 ⚠ | · | · | · |
| GOOGLX | 1.0024 | 277.11 | 276.96 | 276.89/277.37 | 276.85/276.93 | 276.86/276.89 | 276.66/277.74 | 276.47/277.45 | 276.94/277.08 | 276.99/277.03 | 276.76/277.12 | · | · | · |
| MCDX | 1.0212 | · | 272.03 | 272.83/274.01 | 272.00/272.06 | 272.22/272.85 | 272.29/273.45 | · | 271.21/271.49 | · | 270.40/272.84 | 270.53/272.49 | · | · |
| QQQX | 1.0035 | · | 629.31 | 628.60/630.02 | · | 627.43/629.11 | · | 627.73/629.75 | 629.59/629.93 | 630.31/630.39 | · | 629.44/629.96 | · | · |
| MSTRX | 1.0000 | 84.59 | 84.02 | 83.92/84.07 | · | · | · | 83.88/84.16 | 84.09/84.11 | 83.94/83.94 | · | · | 84.02/84.06 | · |
| GLDX | 1.0000 | · | 329.76 | 330.34/330.60 | · | · | · | 329.10/330.24 | 329.43/330.09 | 330.45/330.49 | · | 326.39/330.91 | · | · |
| SPYX | 1.0075 | · | 707.64 | 707.19/707.62 | · | · | · | 706.77/708.57 | 707.51/707.77 | 708.09/708.19 | · | · | · | · |
| AVGOX | 1.0062 | 321.14 | 319.87 | 318.50/321.25 | · | · | · | · | 317.70/318.34 | 319.59/322.21 | · | · | · | · |
| KOX | 1.0226 | · | 97.14 | 96.14/97.24 | · | · | · | · | 97.04/97.24 | 96.90/100.02 | · | · | · | · |
| MSFTX | 1.0073 | 498.58 | 497.88 | 498.18/498.63 | · | · | · | · | · | 497.39/498.37 | · | · | · | · |
| AMDX | 1.0000 | 450.7 | 449.96 | · | · | · | 449.28/450.64 | · | · | 450.33/450.49 | · | · | · | · |
| STRCX | 1.1058 | 96.25 | 95.06 | 95.94/96.29 | · | · | · | 94.88/95.25 | · | · | · | · | · | · |
| INTCX | 1.0000 | 54.347 | 54.24 | 54.20/54.28 | · | · | · | · | · | 54.42/54.44 | · | · | · | · |

CEX bid/ask are derived from CoinGecko's last ± half its book spread. Jupiter is an executable $1k quote. ⚠ MEXC's premium on AAPLX (+38 bp) and METAX (+30 bp) equals the multiplier exactly, but MEXC quotes MCDX per share. Treat MEXC's unit as per-token and unknown.

### Venue units (the most important setting)

| Unit | Venues | Evidence (price ÷ last close, high-multiplier names) |
|---|---|---|
| **Raw token** (= multiplier shares) | Jupiter + all Solana AMMs, Bybit, BloFin, BigONE, LBank | MCDx m=1.021: Jupiter 1.024, Bybit 1.017, BloFin 1.019, BigONE 1.020 |
| **Per share** | Gate (API returns `tokenized_security_info.current_multiplier`), Kraken, Toobit | MCDx: Gate 0.993, Toobit 0.994; NFLXx m=10: Gate 1.008, Kraken 1.008 |
| **Mixed / unknown** | MEXC, BingX, Hyperliquid spot, Nado, Manifest, others | Compared only on names with multiplier < 1.002 |

**Before moving inventory between a raw venue and a per-share venue, deposit and withdraw a small test amount** and check which number each side credits. Units are where the real risk is: send 1.0212 "MCDX" when the other side credits 1.

## Cross-venue taker arbitrage (after normalization)

[data/arb_opportunities.csv](data/arb_opportunities.csv). Fees are standard taker tiers (Kraken 0.40%, Gate/Bybit/BloFin/LBank 0.10%, MEXC 0.05%, Jupiter 0 since its quote is already net of pool fees).

| Token | Buy on | Ask | Sell on | Bid | Gross | Net | Best clip | Max profit | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| MCDX | Gate | 271.49 | Jupiter | 272.83 | 49 bp | 39 bp | $3,437 | $6.74 | Real at snapshot; Gate ask was 273.36 on the live book five minutes later, so it closed |
| MUX | Kraken | 629.86 | HL spot | 635.31 | 87 bp | 37 bp | $3,053 | $5.58 | Kraken book 1.4% wide; HL-spot withdrawability unverified |
| AAPLX | Gate | 346.27 | MEXC | 348.15 | 54 bp | 39 bp | $2,424 | $4.76 | **Unit artifact** (gap = multiplier 38 bp) |
| NVDAX | Gate | 135.08 | Jupiter | 135.35 | 20 bp | 10 bp | $5,862 | $2.92 | Real but inside noise |
| METAX | Bybit | 579.96 | MEXC | 581.98 | 35 bp | 20 bp | $169 | $0.17 | **Unit artifact** |

Live Gate/MEXC/Bybit books at 08:51 UTC on AAPLX: Gate ask 347.47/share vs Bybit bid 348.68/raw = 347.36/share, **−3 bp**. No arb.

**Second look ~1h later** (end-to-end re-run, 13 biggest names): the best net gap was COINX MEXC → Bybit at 15 bp, $4.9k clip, **$3.65**. NVDAX HL-spot → BingX was 16 bp and $2.73. Same picture.

**Why it stays this tight:** Gate, Bybit and Kraken all deposit and withdraw xStocks on Solana (Gate's API lists the SOL chain and mint). Market makers keep the books glued to the 24/7 Hyperliquid perps. What's left is mostly fee and unit noise.

**If you still run it, these are the settings:**
- Pre-position inventory on both legs (USDT on the cheap venue, xStock on the rich one). Fire both legs at once and rebalance over Solana later. Don't transfer per trade: a cycle that waits on withdrawal confirmation will lose the gap.
- Trigger when the **normalized** net gap is ≥ 25 bp after both taker fees. Size to s\* = (g−f)/2k from live depth, not CoinGecko.
- Jupiter leg: `slippageBps` 20–30, priority fee on, `onlyDirectRoutes=false`. Re-quote just before sending; impact on MCDX grows from 14 bp at $100 to 112 bp at $10k.
- Hold USD and USDT legs apart: USDT/USD was 0.9987 on Kraken (−13 bp). That is enough to fake or erase a Kraken-vs-USDT-venue gap.
- Watch Monday 13:30–14:30 UTC (pre-open), ex-dividend dates (the multiplier changes at `newMultiplierEffectiveTimestamp`), and split dates. Those are when per-share and raw venues re-mark unevenly.

## Market making on wide CEX books (better than taking)

The live MCDX book at 08:51 UTC:

| Venue | Unit | Bid | Ask | Per-share bid/ask | Spread |
|---|---|---|---|---|---|
| Gate | share | 270.88 | 273.36 | 270.88 / 273.36 | 92 bp |
| MEXC | share | 270.91 | 273.36 | 270.91 / 273.36 | 90 bp |
| Bybit | raw | 277.75 | 278.15 | 271.98 / 272.37 | 14 bp |

Setting: post maker quotes on MEXC (0% maker on standard spot) at about 271.55 / 272.85 per share, and hedge every fill with a Bybit taker order (10 bp). That leaves about 6–8 bp per round on both sides, with no transfer needed until inventory drifts. MEXC MCDX trades about $57k/day, so this is a few dollars a day per name. It scales across the 20–30 dividend-payer names where Gate/MEXC/Toobit are wide and Bybit is tight.

## Delta-neutral funding carry (biggest edge found)

Long xStock spot + short Hyperliquid HIP-3 perp. Source: [data/perp_basis.csv](data/perp_basis.csv). Funding is a one-hour snapshot; it moves every hour.

| Token | Perp | Funding (APR, to shorts) | Basis (perp vs spot) | Perp OI | Spot venue for the long |
|---|---|---|---|---|---|
| NVDAX | xyz:NVDA | **42.8%** | +34 bp | $564M | Jupiter (8.7 bp round trip at $10k), Bybit, Gate |
| MUX | xyz:MU | **30.9%** | +44 bp (HL mark vs HL-spot) | $155M | HL spot, Kraken (thin) |
| GOOGLX | xyz:GOOGL | **27.5%** | +5 bp | $145M | Bybit, BloFin, Gate, Jupiter |
| STRCX | xyz:STRC | 27.4% | +125 bp | $13M | Jupiter, LBank |
| INTCX | xyz:INTC | 22.0% | +20 bp | $71M | Jupiter, Kraken |
| SNDKX | xyz:SNDK | 20.7% | +93 bp | $47M | Kraken |
| AMDX | xyz:AMD | 15.9% | +16 bp | $20M | Kraken, BigONE |
| most others | xyz:* | 5.5% (floor) | 0–70 bp | | |
| AAPLX | xyz:AAPL | **−9.9%** (shorts pay) | −3 bp | $103M | avoid, or run the reverse |

Worked example, NVDA at $25k notional:
- Entry and exit: about 15 bp spot round trip plus about 2 × 9 bp perp taker (HIP-3 markets charge more than core perps; verify the deployer's fee) ≈ **$83**.
- At 42.8% funding the carry pays about $205/week, so breakeven is about 3 days. At the 5.5% floor it pays $26/week, so breakeven is about 3 weeks. Entering at +34 bp basis adds about $85 if it converges.
- Dividend payers add their yield. The multiplier grows on the long while the perp oracle drops on the ex-date, so the short gains.
- Risks:
  - Funding flips negative (AAPL already has).
  - HL margin calls on Monday-open gaps. Keep ≤ 3× leverage on the short.
  - xStock custody and freeze risk (permanent delegate and pausable extensions on the mint).
  - HIP-3 deployer and oracle risk.

## Liquidity provision

Source: [data/lp_screen.csv](data/lp_screen.csv), USDC-quoted pools with live fee APR.
- **Edge** = 7-day fee APR − LVR for a ±10% concentrated range.
- LVR uses the full-range rate σ²/8 × 21.5 (capital efficiency of ±10%) (Milionis et al. 2022).
- σ = 1-year realized vol of the underlying.

| Pool | Fee tier | TVL | 24h vol | Fee APR 7d | σ | LVR ±10% | Edge |
|---|---|---|---|---|---|---|---|
| AVGOX/USDC Raydium CLMM | 1.00% | $286k | $72k | 182.8% | 0.51 | 69.6% | **+113** |
| AAPLX/USDC Raydium CLMM | 0.25% | $305k | $108k | 63.2% | 0.25 | 16.8% | **+46** |
| MSFTX/USDC Raydium CLMM | 0.25% | $261k | $425k | 72.9% | 0.34 | 30.5% | **+42** |
| MCDX/USDC Raydium CLMM | 1.00% | $311k | $3k | 46.5% (day 2.5%) | 0.21 | 11.6% | +35, lumpy |
| SPYX/USDC Raydium CLMM | 0.01% | $233k | $984k | 20.3% | 0.14 | 5.5% | **+15** |
| STRCX/USDC Raydium CLMM | 0.10% | $218k | $118k | 21.0% | 0.22 | 12.7% | +8 |
| NVDAX/USDC Raydium CLMM | 0.10% | $2.17M | $2.79M | 44.5% | 0.42 | 46.7% | −2 |
| TSLAX/USDC Raydium CLMM | 0.10% | $2.19M | $2.35M | 18.0% | 0.47 | 58.6% | −41 |
| CRCLX/USDC Raydium CLMM | 0.10% | $2.49M | $822k | 18.2% | 0.93 | 234% | −216 |

How to read it:
- **Low-vol, high-fee pools pay.** AAPL, MSFT, AVGO at the 1% tier, SPY.
- **High-vol names lose to arbitrageurs** (CRCL, MSTR, SPCX, HOOD, COIN), whatever the headline APR.
- SOL-quoted pools (NVDAX/SOL 134% APR, SPYX/SOL 70%) are excluded from the edge column. Their risk is the stock/SOL pair vol (~70%+), not the stock's.
- If your range is narrower than the pool average, your fee share and your LVR both go up. The screen assumes you sit at the average.

Settings for xStocks LP:
- **Range:** ±8–12% on USDC pools. Re-center weekly. Widen to about ±15% before Monday open and around earnings: the oracle-less pool can't move until arbitrageurs move it, and they move it against you.
- **Hedge:** short the matching HL perp for the token delta you hold. This turns the position into fees + funding − LVR.
- **Don't LP 0.01–0.05% tiers on volatile names.** Those fees can't cover the jump on Monday's 14:30 UTC open.
- **Seed the empty names.** HDx, ABBVx, CSCOx, CMCSAx, NFLXx, KOx and UNHx have almost no Solana liquidity: a $1k round trip costs 113 bp to 99%. Gate quotes them per share. A 0.25–1% tier pool, priced off Gate and hedged on Gate, would take every Jupiter order for those names, including Ownback's own jar buys. Watch two things: the price-unit conversion (raw vs share), and pump.fun look-alike tokens that DexScreener lists under the same symbols (filtered out here by mint).

## Data files

| File | Contents |
|---|---|
| [fetch.py](fetch.py) | The whole pipeline (stdlib only). `--score` re-scores saved data |
| [data/venues.csv](data/venues.csv) | 647 raw CoinGecko tickers (unnormalized) |
| [data/jupiter_quotes.csv](data/jupiter_quotes.csv) | Executable Solana buy/sell at $100/$1k/$10k, per raw token, with route |
| [data/multipliers.csv](data/multipliers.csv) | On-chain `scaledUiAmount` multiplier per mint |
| [data/matrix.csv](data/matrix.csv) | Normalized per-share bid/ask, token × venue |
| [data/arb_opportunities.csv](data/arb_opportunities.csv) | Best buy/sell pair per token, optimal clip, max profit |
| [data/perps.csv](data/perps.csv), [data/perp_basis.csv](data/perp_basis.csv) | HL HIP-3 mark, oracle, funding, OI, basis vs spot |
| [data/dex_pools.csv](data/dex_pools.csv), [data/lp_screen.csv](data/lp_screen.csv) | Every real pool (pump.fun copies dropped), fee APR, LVR edge |
| [data/closes.csv](data/closes.csv), [data/vols.csv](data/vols.csv) | Underlying last close, 1-year realized vol |

## Limits of this snapshot

- **One moment, off-hours Monday.** Gaps, funding and fee APR move hourly. Re-run before acting, ideally across a full week including the US open.
- **CEX bid/ask are approximate.** They come from CoinGecko's last price ± its spread, with ±2% depth. Only the AAPLX and MCDX gaps were checked against live books.
- **Fee assumptions.** CEX fees are standard taker tiers. Withdrawal fees and HIP-3 perp fees were not fetched.
- **EVM coverage.** EVM pools are thin in DexScreener (4 found). The xStocks EVM addresses on Arbitrum, BNB and Mantle may differ from the Ethereum address used.
- **Transfers.** The xBridge (Chainlink CCIP, Solana ↔ Ethereum) and primary mint/redeem were not tested. Primary mint/redeem is KYC'd qualified investors only, reportedly with a ~$100k minimum, so it is no retail arb leg.

Sources: [xBridge launch (Crypto Briefing)](https://cryptobriefing.com/tokenized-stocks-bridge-xbridge-launch/), [Chainlink Today on xBridge](https://chainlinktoday.com/backed-partners-with-chainlink-to-launch-ccip-powered-xbridge-for-xstocks/), [DefiLlama xStocks](https://defillama.com/rwa/platform/xstocks), [Kraken xStocks legal](https://kraken.com/legal/xstocks), [Coinpaprika on Backed](https://coinpaprika.com/education/backed-finance-btokens/).

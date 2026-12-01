"""Snapshot every venue quoting xStocks, then score cross-venue arbitrage and LP yield.

Run: python3 docs/research/xStocks/fetch.py [min_24h_vol_usd]   (stdlib only, public APIs, ~6 min)
     python3 docs/research/xStocks/fetch.py --score              (re-score saved data only)
Writes CSVs to docs/research/xStocks/data/. Read-only: no keys, no orders.
"""
import csv, json, math, sys, time, urllib.request, urllib.error
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).parent / "data"
USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
MIN_VOL = float(next((a for a in sys.argv[1:] if a[0].isdigit()), 10_000))
SIZES = [100, 1_000, 10_000]  # USD clip sizes for executable Jupiter quotes
# Taker fee per venue (fraction). shortcut: published standard tiers as of 2026-11, VIP/maker tiers are lower; re-check before trading.
FEES = {"kraken": 0.0040, "bybit_spot": 0.0010, "gate": 0.0010, "bitget": 0.0010, "mxc": 0.0005, "kucoin": 0.0010,
        "blofin_spot": 0.0010, "bigone": 0.0020, "bingx": 0.0010, "okex": 0.0010, "htx": 0.0020, "lbank": 0.0010,
        "coinex": 0.0020, "xt": 0.0020, "bitmart": 0.0025, "ascendex": 0.0010, "whitebit": 0.0010, "pionex": 0.0005}
DEX_FEE = 0.0030  # pools whose quote is not from Jupiter: assume a 30 bp pool fee


def get(url, body=None, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
                                         headers={"content-type": "application/json", "user-agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(30 * (i + 1)); continue
            if e.code in (400, 404): return None
            time.sleep(3)
        except Exception:
            time.sleep(3)
    return None


def write(name, rows):
    if not rows: return
    with open(OUT / name, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)


def universe():
    data = json.load(open(ROOT / "docs/research/tokenized-stocks-data.json"))
    vol = {r[13]: (r[0], r[3], r[7] or 0) for r in data["tokens"] if r[2] == "xStocks"}
    mint_of = {cg: m for m, cg in json.load(open(ROOT / "database/registry/raw/coingecko-xstocks.json"))["coinIdByMint"].items()}
    evm = {r["mint"]: r["ethereum"] for r in csv.DictReader(open(ROOT / "database/registry/raw/xstocks-solana.csv"))}
    toks = [dict(cg=cg, sym=s, under=u, vol=v, mint=mint_of.get(cg), evm=evm.get(mint_of.get(cg)))
            for cg, (s, u, v) in vol.items() if v >= MIN_VOL]
    return sorted(toks, key=lambda t: -t["vol"])


def cex_tickers(t):
    rows, now = [], datetime.now(timezone.utc)
    for page in (1, 2):
        d = get(f"https://api.coingecko.com/api/v3/coins/{t['cg']}/tickers?depth=true&page={page}")
        time.sleep(2.5)
        if not d or not d.get("tickers"): break
        for k in d["tickers"]:
            age_h = (now - datetime.fromisoformat(k["last_traded_at"].replace("Z", "+00:00"))).total_seconds() / 3600 if k.get("last_traded_at") else 99
            px, spr = k["converted_last"]["usd"], k.get("bid_ask_spread_percentage")
            rows.append(dict(token=t["sym"], venue=k["market"]["identifier"], pair=f"{k['base'][:12]}/{k['target'][:12]}",
                             last_usd=px, spread_pct=round(spr, 4) if spr else "",
                             bid=round(px * (1 - (spr or 0) / 200), 4), ask=round(px * (1 + (spr or 0) / 200), 4),
                             depth_up_2pct=round(k.get("cost_to_move_up_usd") or 0), depth_down_2pct=round(k.get("cost_to_move_down_usd") or 0),
                             vol_24h=round(k["converted_volume"]["usd"]), age_h=round(age_h, 2),
                             usable=int(not k["is_stale"] and not k["is_anomaly"] and age_h < 6 and k["converted_volume"]["usd"] >= 1000),
                             url=k.get("trade_url") or ""))
        if len(d["tickers"]) < 100: break
    return rows


def jupiter(t):
    """Executable Solana price at each size. Prices are per RAW token (outAmount / 1e8), not per displayed share."""
    rows = []
    for usd in SIZES:
        b = get(f"https://lite-api.jup.ag/swap/v1/quote?inputMint={USDC}&outputMint={t['mint']}&amount={usd * 10**6}&slippageBps=50")
        time.sleep(1.1)
        if not b: continue
        qty = int(b["outAmount"]) / 10**8  # xStocks SPL mints use 8 decimals (checked on-chain for AAPLx, MCDx)
        s = get(f"https://lite-api.jup.ag/swap/v1/quote?inputMint={t['mint']}&outputMint={USDC}&amount={b['outAmount']}&slippageBps=50")
        time.sleep(1.1)
        bid = int(s["outAmount"]) / 1e6 / qty if s else None
        rows.append(dict(token=t["sym"], size_usd=usd, raw_ask=round(usd / qty, 4), raw_bid=round(bid, 4) if bid else "",
                         round_trip_bps=round((usd / qty - bid) / (usd / qty) * 1e4, 1) if bid else "",
                         route=" > ".join(p["swapInfo"]["label"] for p in b["routePlan"])))
    return rows


def multipliers(toks):
    """Token-2022 scaledUiAmount multiplier per mint: 1 raw token displays as `multiplier` shares (dividends reinvested)."""
    rows, now = [], time.time()
    ms = [t for t in toks if t["mint"]]
    for i in range(0, len(ms), 100):
        r = get("https://api.mainnet-beta.solana.com", {"jsonrpc": "2.0", "id": 1, "method": "getMultipleAccounts",
                                                         "params": [[t["mint"] for t in ms[i:i + 100]], {"encoding": "jsonParsed"}]})
        for t, acc in zip(ms[i:i + 100], (r or {}).get("result", {}).get("value") or []):
            ext = next((e["state"] for e in (acc or {}).get("data", {}).get("parsed", {}).get("info", {}).get("extensions", [])
                        if e["extension"] == "scaledUiAmountConfig"), None)
            m = 1.0
            if ext:
                m = float(ext["newMultiplier"] if now >= int(ext["newMultiplierEffectiveTimestamp"]) else ext["multiplier"])
            rows.append(dict(token=t["sym"], under=t["under"], mint=t["mint"], multiplier=m))
    return rows


def pools(t):
    rows = []
    for chain, addr in (("solana", t["mint"]), *((c, t["evm"]) for c in ("ethereum", "arbitrum", "bsc", "mantle"))):
        if not addr: continue
        d = get(f"https://api.dexscreener.com/token-pairs/v1/{chain}/{addr}") or []
        time.sleep(0.35)
        for p in d:
            liq = (p.get("liquidity") or {}).get("usd") or 0
            if p["baseToken"]["address"].lower() != addr.lower() or liq < 1000: continue  # drop pump.fun copies and dust
            v = (p.get("volume") or {}).get("h24") or 0
            rows.append(dict(token=t["sym"], chain=chain, dex=p["dexId"], kind=",".join(p.get("labels") or []),
                             quote=p["quoteToken"]["symbol"], price_usd=float(p["priceUsd"]), liquidity_usd=round(liq),
                             vol_24h=round(v), turnover=round(v / liq, 3), pool=p["pairAddress"]))
    return rows


def lp_fee_info(p):
    """Live fee tier and fee APR from the pool's own AMM API (Solana only)."""
    if p["dex"] == "raydium":
        d = get(f"https://api-v3.raydium.io/pools/info/ids?ids={p['pool']}")
        x = (d or {}).get("data") or [None]
        x = x[0]
        if x: return x.get("feeRate"), (x.get("day") or {}).get("feeApr"), (x.get("week") or {}).get("feeApr")
    if p["dex"] == "orca":
        d = get(f"https://api.orca.so/v2/solana/pools/{p['pool']}")
        x = (d or {}).get("data")
        if x:
            fee = float(x.get("feeRate") or 0) / 1e6
            y = (x.get("yieldOverTvl") or 0)
            return fee, round(float(y) * 365 * 100, 2) if y else None, None
    if p["dex"] == "meteora":
        x = get(f"https://dlmm-api.meteora.ag/pair/{p['pool']}")
        if x: return float(x.get("base_fee_percentage") or 0) / 100, x.get("apr"), None
    return None, None, None


def closes(toks):
    """Last regular-session close of each underlying (per share), the unit-free reference."""
    rows = []
    for t in toks:
        d = get(f"https://query1.finance.yahoo.com/v8/finance/chart/{t['under'].replace('.', '-')}?range=1d&interval=1d")
        time.sleep(0.3)
        m = ((d or {}).get("chart", {}).get("result") or [{}])[0].get("meta", {})
        if m.get("regularMarketPrice"):
            rows.append(dict(token=t["sym"], under=t["under"], close=m["regularMarketPrice"],
                             close_time=datetime.fromtimestamp(m["regularMarketTime"], timezone.utc).isoformat()))
    return rows


def vols(toks):
    """1-year realized annual volatility of each underlying, from daily closes."""
    rows = []
    for t in toks:
        d = get(f"https://query1.finance.yahoo.com/v8/finance/chart/{t['under'].replace('.', '-')}?range=1y&interval=1d")
        time.sleep(0.3)
        try: c = [x for x in d["chart"]["result"][0]["indicators"]["quote"][0]["close"] if x]
        except (TypeError, KeyError, IndexError): continue
        r = [math.log(c[i] / c[i - 1]) for i in range(1, len(c))]
        if len(r) < 20: continue
        m = sum(r) / len(r)
        rows.append(dict(token=t["sym"], sigma_1y=round(math.sqrt(sum((x - m) ** 2 for x in r) / (len(r) - 1) * 252), 3)))
    return rows


def hl_perps():
    out = {}
    meta = get("https://api.hyperliquid.xyz/info", {"type": "perpDexs"}) or []
    for dex in [d["name"] for d in meta if d]:
        r = get("https://api.hyperliquid.xyz/info", {"type": "metaAndAssetCtxs", "dex": dex})
        if not r: continue
        for a, c in zip(r[0]["universe"], r[1]):
            sym = a["name"].split(":")[-1]
            if c.get("markPx") and float(c.get("dayNtlVlm") or 0) > 0:
                out.setdefault(sym, []).append(dict(market=a["name"], mark=float(c["markPx"]), oracle=float(c["oraclePx"]),
                                                    funding_hr=float(c["funding"]), oi_usd=float(c["openInterest"]) * float(c["markPx"]),
                                                    vol_24h=float(c["dayNtlVlm"])))
    return out


def best_arb(rows, fee):
    """Best buy-low/sell-high pair across usable venues. Linear book: impact(s)=2%*s/depth.
    profit(s)=s*(g-f)-s^2*k, k=0.01/D_buy+0.01/D_sell -> s*=(g-f)/2k, max=(g-f)^2/4k."""
    best = None
    for a in rows:
        for b in rows:
            if a is b or a["venue"] == b["venue"] or not (a["depth_up_2pct"] and b["depth_down_2pct"]): continue
            g = b["bid"] / a["ask"] - 1
            f = fee(a["venue"]) + fee(b["venue"])
            if g <= f: continue
            k = 0.01 / a["depth_up_2pct"] + 0.01 / b["depth_down_2pct"]
            s, pnl = (g - f) / (2 * k), (g - f) ** 2 / (4 * k)
            if not best or pnl > best["max_profit_usd"]:
                best = dict(buy_on=a["venue"], buy_ask=a["ask"], sell_on=b["venue"], sell_bid=b["bid"],
                            gross_bps=round(g * 1e4, 1), fees_bps=round(f * 1e4, 1), net_bps=round((g - f) * 1e4, 1),
                            optimal_size_usd=round(s), max_profit_usd=round(pnl, 2),
                            buy_depth_2pct=a["depth_up_2pct"], sell_depth_2pct=b["depth_down_2pct"])
    return best


def main():
    OUT.mkdir(exist_ok=True)
    toks = universe()
    print(f"{len(toks)} xStocks with 24h vol >= ${MIN_VOL:,.0f}", flush=True)
    perps = hl_perps()
    venues, jup, pls, perp_rows = [], [], [], []
    for i, t in enumerate(toks):
        tk = cex_tickers(t)
        venues += tk
        if t["mint"]: jup += jupiter(t)
        pls += pools(t)
        perp_rows += [dict(token=t["sym"], **p, funding_apr_pct=round(p["funding_hr"] * 24 * 365 * 100, 2)) for p in perps.get(t["under"], [])]
        print(f"[{i+1}/{len(toks)}] {t['sym']}: {len(tk)} tickers", flush=True)
    for p in sorted(pls, key=lambda p: -p["liquidity_usd"])[:40]:
        if p["chain"] == "solana":
            p["fee_rate"], p["fee_apr_day"], p["fee_apr_week"] = lp_fee_info(p); time.sleep(0.4)
    for p in pls: p.setdefault("fee_rate", ""); p.setdefault("fee_apr_day", ""); p.setdefault("fee_apr_week", "")
    write("venues.csv", venues); write("jupiter_quotes.csv", jup); write("dex_pools.csv", pls)
    write("perps.csv", perp_rows); write("multipliers.csv", multipliers(toks)); write("closes.csv", closes(toks)); write("vols.csv", vols(toks))
    (OUT / "snapshot.txt").write_text(datetime.now(timezone.utc).isoformat() + "\n")


# Solana/EVM AMM tickers on CoinGecko carry a synthetic ~0.6% spread; Jupiter's executable quotes replace them.
# shortcut: venue list taken from the 2026-11-23 snapshot, add new AMM ids here if they show up.
AMMS = {"raydium-clmm", "raydium2", "orca", "meteora", "byreal", "hadron", "fluxion", "pancakeswap-v3-solana",
        "uniswap-v3-x-layer", "uniswap-v4-monad", "reservoir-v3-ink", "metric-ethereum"}
# Price unit per venue. Solana xStocks are Token-2022 with a scaledUiAmount multiplier (dividends reinvested, splits):
# 1 raw token = `multiplier` shares. Evidence 2026-11-23, price / last close on high-multiplier tokens
# (MCDx m=1.021: Jupiter 1.024, Bybit 1.017, BloFin 1.019, BigONE 1.020 vs Gate 0.993, MEXC 0.994, Toobit 0.994;
#  NFLXx m=10: Gate 1.008, Kraken 1.008; STRCx m=1.106: LBank 1.123). Unlisted venues = unknown.
UNITS = {"jupiter": "raw", "bybit_spot": "raw", "blofin_spot": "raw", "bigone": "raw", "lbank": "raw",
         "gate": "share", "kraken": "share", "mxc": "share", "toobit": "share"}


def score():
    """Normalize every venue to USD per underlying share, then build the matrix, arb list and perp basis."""
    rd = lambda n: list(csv.DictReader(open(OUT / n)))
    mult = {r["token"]: float(r["multiplier"]) for r in rd("multipliers.csv")}
    perps = rd("perps.csv")
    rows = [dict(r, **{k: float(r[k]) for k in ("last_usd", "bid", "ask", "depth_up_2pct", "depth_down_2pct", "vol_24h")})
            for r in rd("venues.csv") if r["usable"] == "1" and r["venue"] not in AMMS and r["spread_pct"]]
    for j in rd("jupiter_quotes.csv"):  # Jupiter at $1k is the Solana venue; depth from the $10k quote's extra impact
        if j["size_usd"] != "1000" or not j["raw_bid"]: continue
        big = next((x for x in rd("jupiter_quotes.csv") if x["token"] == j["token"] and x["size_usd"] == "10000" and x["raw_bid"]), None)
        imp = max(float(big["raw_ask"]) / float(j["raw_ask"]) - 1, 1e-5) if big else 0.01
        rows.append(dict(token=j["token"], venue="jupiter", pair="solana", bid=float(j["raw_bid"]), ask=float(j["raw_ask"]),
                         last_usd=(float(j["raw_bid"]) + float(j["raw_ask"])) / 2, vol_24h=0,
                         depth_up_2pct=min(9000 * 0.02 / imp, 5e6), depth_down_2pct=min(9000 * 0.02 / imp, 5e6)))
    close = {r["token"]: float(r["close"]) for r in rd("closes.csv")}
    mark = {p["token"]: float(p["mark"]) for p in sorted(perps, key=lambda p: float(p["vol_24h"]))}  # most-traded perp wins
    for r in rows:
        m = mult.get(r["token"], 1)
        r["unit"] = UNITS.get(r["venue"], "unknown")
        if r["unit"] == "raw":
            for k in ("last_usd", "bid", "ask"): r[k] = r[k] / m
    # a venue of unknown unit is only comparable when the multiplier is inside the noise
    rows = [r for r in rows if r["unit"] != "unknown" or mult.get(r["token"], 1) < 1.002]
    by = {}
    for r in rows: by.setdefault(r["token"], []).append(r)
    arbs, matrix, venue_cols = [], [], sorted({r["venue"] for r in rows}, key=lambda v: -sum(1 for r in rows if r["venue"] == v))
    fee = lambda v: 0.0 if v == "jupiter" else FEES.get(v, 0.001)  # Jupiter quotes already net of pool fees
    for t, rs in by.items():
        px = sorted(r["last_usd"] for r in rs)
        mid = px[(len(px) - 1) // 2]
        anchor = mark.get(t) or close.get(t, mid)  # 24/7 perp mark beats a stale weekend close
        live = [r for r in rs if abs(r["last_usd"] / anchor - 1) < 0.05]  # >5% off last close = bad ticker or dead pool, not an arb
        if not live: continue
        mid = sorted(r["last_usd"] for r in live)[(len(live) - 1) // 2]
        row = dict(token=t, multiplier=round(mult.get(t, 1), 4), last_close=close.get(t, ""), per_share_mid=round(mid, 4),
                   mid_vs_close_bps=round((mid / close[t] - 1) * 1e4, 1) if t in close else "", perp_mark=mark.get(t, ""), venues=len(live))
        for v in venue_cols:
            x = next((r for r in live if r["venue"] == v), None)
            row[v] = f"{x['bid']:.2f}/{x['ask']:.2f}" if x else ""
        matrix.append(row)
        a = best_arb(live, fee)
        if a: arbs.append(dict(token=t, multiplier=round(mult.get(t, 1), 4), per_share_mid=round(mid, 4), venues_live=len(live), **{k: round(v, 4) if isinstance(v, float) else v for k, v in a.items()}))
    basis = []
    for p in perps:
        mid = next((m["per_share_mid"] for m in matrix if m["token"] == p["token"]), None)
        if mid: basis.append(dict(p, spot_per_share=mid, basis_bps=round((float(p["mark"]) / mid - 1) * 1e4, 1)))
    write("matrix.csv", sorted(matrix, key=lambda m: -m["venues"]))
    write("arb_opportunities.csv", sorted(arbs, key=lambda a: -a["max_profit_usd"]))
    write("perp_basis.csv", basis)
    write("lp_screen.csv", lp_screen(rd("dex_pools.csv"), {r["token"]: float(r["sigma_1y"]) for r in rd("vols.csv")}))
    print(f"{len(matrix)} tokens, {len(arbs)} with a net-positive cross-venue gap")


E_PM10 = 1 / (1 - 1.1 ** -0.5)  # capital efficiency of a +/-10% concentrated range vs full range (~21.5x)


def lp_screen(pools, sigma):
    """LP edge = fee APR - LVR. LVR of a full-range CPMM is sigma^2/8 per year (Milionis et al. 2022);
    a concentrated range earns and loses ~E times more per dollar while in range."""
    out = []
    for p in pools:
        apr = p["fee_apr_week"] or p["fee_apr_day"]
        sg = sigma.get(p["token"])
        if not apr or not sg: continue
        lvr = sg * sg / 8 * 100
        stable = p["quote"] in ("USDC", "USDT", "PYUSD", "USDG")
        out.append(dict(token=p["token"], dex=p["dex"], quote=p["quote"], fee_tier_pct=round(float(p["fee_rate"] or 0) * 100, 3),
                        tvl_usd=p["liquidity_usd"], vol_24h=p["vol_24h"], turnover=p["turnover"], fee_apr_day=p["fee_apr_day"],
                        fee_apr_week=p["fee_apr_week"], sigma_1y=sg, lvr_full_range_apr=round(lvr, 2),
                        lvr_pm10pct_apr=round(lvr * E_PM10, 1),
                        # non-stable quotes carry the pair's vol (stock vs SOL etc.), not modeled here
                        edge_pm10pct_apr=round(float(apr) - lvr * E_PM10, 1) if stable else "", pool=p["pool"]))
    return sorted(out, key=lambda r: -(r["edge_pm10pct_apr"] if r["edge_pm10pct_apr"] != "" else -1e9))


if __name__ == "__main__":
    # self-check of the closed form: gap 1%, fees 0.2%, $100k depth both sides -> s*=$20k, profit=$80
    r = best_arb([dict(venue="x", bid=99, ask=100, depth_up_2pct=1e5, depth_down_2pct=1e5),
                  dict(venue="y", bid=101, ask=102, depth_up_2pct=1e5, depth_down_2pct=1e5)], lambda v: 0.001)
    assert r["optimal_size_usd"] == 20000 and abs(r["max_profit_usd"] - 80) < 0.01, r
    if "--score" not in sys.argv: main()
    score()

"use client";

/**
 * Markets (docs/12-markets.md, D34–D37): the list (phone list / laptop table + preview), the asset page
 * with its chart, and the buy/sell panel. Buys go through POST /buys with a `market` quote (never jars);
 * sells through /sells. Every section fails on its own; prices never block a render.
 */
import { LoanOptions } from "./lending";
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { ArrowRight, ChevronRight, Copy, ExternalLink, RefreshCw, Search, ShieldCheck, Star, WifiOff, X } from "lucide-react";
import { useApp } from "../app-context";
import { ConfirmAction, Monogram, Ring, RouteStrip, Sheet, Spinner, haptic, useMedia } from "../ui";
import { Empty, ErrorState, Skeleton, SkeletonList } from "../states";
import { api, ApiError, type Candle, type ChartRange, type MarketBuyReview, type MarketDetail, type MarketItem, type MarketTrade, type FeeMode, type NetworkFees, type SellReview, type SignableAction, type SellSize } from "../../lib/api";
import { prefetchApi, refreshAll, useApi } from "../../lib/use-api";
import { errorCopy, marketCopy as copy } from "../../lib/copy";
import { isNoopAction, signAction, type StepUpdate } from "../../lib/sign-action";
import { assetName, toneFor } from "../../lib/assets";
import { fmtUsd6 } from "../../lib/money";
import { ChainTag, IssuerTag, RouteTags, TOKENIZERS, VENUES, VenueTag } from "../venue-tags";
import { BEST, CompareExchanges, ExchangeLine, type ExchangePick } from "../compare-exchanges";
import { ago, change, estQty, fmtBps, fmtCompact, fmtFee, fmtPrice, filterMarkets, isStale, isThin, loadStarred, pctOfUsd6, qtyValueUsd6, saveStarred, signedUsd, sortMarkets, sparkPoints, usMarketCopy } from "../../lib/markets";
import { FlowHead } from "./home";
import { ArcPlan, FeePicker, dollarsToUsd6, usd6ToDollarsInput } from "./buy";
import { FEE_MODE_KEY, feeModeViews, gasForBatch } from "../../lib/fee-modes";
import type { Hover } from "../markets/price-chart-impl";

const PriceChart = dynamic(() => import("../markets/price-chart-impl"), { ssr: false, loading: () => <div className="skeleton chart-skel" /> });

const MIN_BUY_USD6 = 100_000n;
const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : (e as { code?: string })?.code);
const bi = (v: string | null | undefined) => { try { return BigInt(v ?? 0); } catch { return 0n; } };
const open = (id: string) => `/markets/${encodeURIComponent(id)}`;

/** A failed section shows a small retry card; the rest of the page keeps working. */
class SectionBoundary extends Component<{ children: ReactNode; label?: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="mk-failed" role="alert"><span>{copy.sectionFailed}</span>
      <button className="button quiet sm" onClick={() => this.setState({ error: null })}><RefreshCw size={14} /> Retry</button></div>;
  }
}

function Spark({ values, up }: { values: string[]; up: boolean | null }) {
  const pts = sparkPoints(values);
  return <svg className={`spark ${up == null ? "flat" : up ? "up" : "dn"}`} viewBox="0 0 48 20" aria-hidden="true">{pts && <polyline points={pts} />}</svg>;
}

function Pill({ bps }: { bps: number | null | undefined }) {
  const ch = change(bps);
  return ch ? <span className={`mk-pill ${ch.cls}`}>{ch.text}</span> : <span className="mk-pill flat">—</span>;
}

function useOnline() {
  const [on, setOn] = useState(true);
  useEffect(() => { const f = () => setOn(navigator.onLine); f(); addEventListener("online", f); addEventListener("offline", f); return () => { removeEventListener("online", f); removeEventListener("offline", f); }; }, []);
  return on;
}

/** Poll prices for the rows on screen only: one batched call every 15 s, paused when the tab is hidden. */
function useVisiblePrices() {
  const visible = useRef(new Set<string>());
  const [live, setLive] = useState<Record<string, { priceUsd6: string | null; priceAt: string | null; change24hBps: number | null }>>({});
  const io = useRef<IntersectionObserver | null>(null);
  // Created on first use: rows mount (and call `observe`) before effects run.
  const getIo = () => (io.current ??= new IntersectionObserver(es => {
    for (const e of es) { const id = (e.target as HTMLElement).dataset.id!; if (e.isIntersecting) visible.current.add(id); else visible.current.delete(id); }
  }, { rootMargin: "120px" }));
  useEffect(() => {
    const tick = async () => {
      if (document.visibilityState !== "visible" || !visible.current.size) return;
      try { const r = await api.marketPrices([...visible.current].slice(0, 50)); setLive(prev => ({ ...prev, ...r.prices })); } catch { /* keep last */ }
    };
    const t = setInterval(tick, 15_000);
    return () => { clearInterval(t); io.current?.disconnect(); io.current = null; visible.current.clear(); };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const observe = useCallback((node: HTMLElement | null) => { if (node) getIo().observe(node); }, []);
  return { live, observe };
}

function prefetchAsset(id: string) {
  prefetchApi(`market:${id}`, () => api.market(id));
  prefetchApi(`candles:${id}:1D`, () => api.candles(id, "1D"));
}

/** Pool liquidity, or "No pools" when no Solana exchange holds any (most tokenized stocks today). */
const depth = (usd6: string | null | undefined) => usd6 && usd6 !== "0" ? fmtCompact(usd6) : <span className="muted">No pools</span>;

const CHIPS: [string, string][] = [["all", "All"], ["yours", "Yours"], ["starred", "Starred"], ["stock", "Stocks"], ["index", "Index funds"], ["commodity", "Commodities"]];

// ─────────────────────────────── List ───────────────────────────────

export function Markets() {
  const { navigate } = useApp();
  const wide = useMedia("(min-width: 900px)");
  const online = useOnline();
  const m = useApi("markets", api.markets);
  const [q, setQ] = useState("");
  const [chip, setChip] = useState("all");
  const [issuer, setIssuer] = useState("all"); // D46 tokenizer filter
  const [showAll, setShowAll] = useState(false);
  const [starred, setStarred] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const { live, observe } = useVisiblePrices();
  useEffect(() => setStarred(loadStarred()), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "/" && !(e.target as HTMLElement).closest("input, textarea")) { e.preventDefault(); search.current?.focus(); } };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);

  const items = useMemo(() => (m.data?.items ?? []).map(i => live[i.assetId] ? { ...i, ...live[i.assetId] } : i), [m.data, live]);
  const shown = useMemo(() => sortMarkets(filterMarkets(items, q, chip, starred, issuer, showAll), "popular"), [items, q, chip, starred, issuer, showAll]);
  const byIssuer = (k: string) => items.filter(i => (i.issuer ?? "").toLowerCase() === k.toLowerCase()).length;
  const held = items.filter(i => i.held);
  const star = (id: string) => { const s = new Set(starred); if (s.has(id)) s.delete(id); else s.add(id); setStarred(s); saveStarred(s); haptic(5); };
  const selected = shown.find(i => i.assetId === sel) ?? shown[0];

  const head = wide
    ? <header className="page-head"><div><p className="kicker">Buy and sell directly</p><h1 className="h-page">Markets</h1></div>{m.data && <span className={`mk-status ${m.data.usMarket}`}>{usMarketCopy[m.data.usMarket]}{m.data.usMarket !== "open" ? " · prices move 24/7 on-chain" : ""}</span>}</header>
    : <><FlowHead title="Markets" back="/" />{m.data && <span className={`mk-status ${m.data.usMarket}`}>{usMarketCopy[m.data.usMarket]}</span>}</>;

  const liveTok = TOKENIZERS.filter(t => t.live), soon = [...TOKENIZERS, ...VENUES].filter(t => !t.live);
  // One bar: search + category tabs on top; source segmented control and the "only priced" switch below.
  const controls = <div className="mk-controls">
    <div className="mk-bar">
      <label className="mk-search"><Search size={16} /><input ref={search} id="mk-search" type="search" placeholder={`Search ${items.length ? items.length.toLocaleString() : ""} assets: Apple, AAPL, gold…`} value={q} onChange={e => setQ(e.target.value)} aria-label="Search markets" />{q ? <button className="icon-btn sm" aria-label="Clear search" onClick={() => setQ("")}><X size={14} /></button> : wide && <kbd>/</kbd>}</label>
      <div className="mk-tabs h-scroll" role="tablist" aria-label="Filter">
        {CHIPS.filter(([k]) => k !== "yours" || held.length).map(([k, label]) => <button key={k} role="tab" aria-selected={chip === k} className={chip === k ? "on" : ""} onClick={() => setChip(k)}>{label}{k === "yours" && <span className="mk-tab-n">{held.length}</span>}</button>)}
      </div>
    </div>
    {/* D46: where the token comes from. Live tokenizers filter; upcoming ones are named, not clickable. */}
    <div className="mk-sub-bar">
      <div className="mk-seg" role="group" aria-label="Tokenized by">
        <span className="mk-seg-label">Tokenized by</span>
        <button className={issuer === "all" ? "on" : ""} aria-pressed={issuer === "all"} onClick={() => setIssuer("all")}>All</button>
        {liveTok.map(t => <button key={t.key} className={issuer === t.key ? "on" : ""} aria-pressed={issuer === t.key} title={t.note} onClick={() => setIssuer(t.key)}>{t.label}{m.data && <span className="mk-tab-n">{byIssuer(t.key).toLocaleString()}</span>}</button>)}
      </div>
      {!q && chip === "all" && m.data && <label className="mk-switch"><input type="checkbox" checked={!showAll} onChange={e => setShowAll(!e.target.checked)} /><span className="mk-switch-ui" aria-hidden="true" />Only easy to trade</label>}
      {soon.length > 0 && <span className="fineprint mk-soon">Soon: {soon.map(t => t.label).join(", ")}</span>}
    </div>
  </div>;

  const empty = m.data && !shown.length ? <Empty title={q ? copy.noMatch(q) : chip === "starred" ? "Nothing starred yet" : "Nothing here"} body={chip === "starred" ? "Tap the star on an asset to keep it here." : undefined} /> : null;

  return <div className={`page mk-page ${wide ? "wide" : "flow"}`}>
    {head}
    {!online && <div className="error-state"><WifiOff size={18} /><span>{copy.offline}</span></div>}
    {!m.data && <ErrorState error={m.error} onRetry={m.reload} />}
    {controls}
    {!m.data && m.loading && <SkeletonList rows={8} />}

    {!wide && held.length > 0 && chip === "all" && !q && <section className="block">
      <p className="micro">Your assets</p>
      <div className="mk-yours h-scroll">{held.map(i => { const ch = change(i.change24hBps); return <button key={i.assetId} className="mk-ycard" onClick={() => navigate(open(i.assetId))}>
        <span className="mk-ytoken">{i.token}</span><strong className="num">{fmtUsd6(i.positionUsd6)}</strong>{ch && <span className={`mk-ych ${ch.cls}`}>{ch.text}</span>}
      </button>; })}</div>
    </section>}

    {m.data && <p className="fineprint mk-count">{shown.length.toLocaleString()} {shown.length === 1 ? "asset" : "assets"}{!showAll && !q && chip === "all" ? " easy to trade" : ""}</p>}
    {m.data && (wide ? <div className="mk-grid">
      <div className="card mk-table-wrap" tabIndex={0} aria-label="Markets table. Arrow keys move, Enter opens."
        onKeyDown={e => {
          const i = shown.findIndex(x => x.assetId === selected?.assetId);
          if (e.key === "ArrowDown" && i < shown.length - 1) { e.preventDefault(); setSel(shown[i + 1].assetId); }
          if (e.key === "ArrowUp" && i > 0) { e.preventDefault(); setSel(shown[i - 1].assetId); }
          if (e.key === "Enter" && selected) navigate(open(selected.assetId));
        }}>
        <table className="mk-table">
          <thead><tr><th className="mk-star-col"><span className="sr-only">Star</span></th><th>Asset</th><th className="r">Price · 24h</th><th className="r mk-trend-col">Trend</th><th className="r" title="Money in Solana exchange pools, and what traded in the last 24 hours">Liquidity · Vol</th><th className="r">You own</th></tr></thead>
          <tbody>{shown.map(i => { const name = assetName(i.assetId, i.name); const stale = isStale(i.priceAt); return <tr key={i.assetId} data-id={i.assetId} ref={observe} className={selected?.assetId === i.assetId ? "sel" : ""}
            onClick={() => { setSel(i.assetId); prefetchAsset(i.assetId); }} onDoubleClick={() => navigate(open(i.assetId))} onMouseEnter={() => prefetchAsset(i.assetId)}>
            <td className="mk-star-col"><button className={`mk-star ${starred.has(i.assetId) ? "on" : ""}`} aria-label={starred.has(i.assetId) ? `Unstar ${name}` : `Star ${name}`} aria-pressed={starred.has(i.assetId)} onClick={e => { e.stopPropagation(); star(i.assetId); }}><Star size={16} /></button></td>
            <td className="mk-asset"><span className="mk-an"><Monogram name={name} icon={i.icon} tone={toneFor(i.assetId)} size={32} /><span className="mk-an-text"><b className="clip">{name}</b><span className="mk-an-sub"><span className="mk-tok">{i.token}</span><IssuerTag issuer={i.issuer} />{i.priceUsd6 == null ? <span className="muted">No live price</span> : isThin(i) ? <span className="mk-thin">{copy.thin}</span> : null}</span></span></span></td>
            <td className="r"><span className={`mk-cell2 num ${stale || isThin(i) ? "muted" : ""}`}><b>{fmtPrice(i.priceUsd6)}</b><Pill bps={i.change24hBps} /></span></td>
            <td className="r mk-trend-col"><Spark values={i.spark} up={i.change24hBps == null ? null : i.change24hBps >= 0} /></td>
            <td className="r" title={i.exchanges ? `Across ${i.exchanges} exchange${i.exchanges === 1 ? "" : "s"}` : "No Solana exchange pools found"}><span className="mk-cell2 num">{depth(i.liquidityUsd6)}<span className="muted small">{i.volume24hUsd6 && i.volume24hUsd6 !== "0" ? `Vol ${fmtCompact(i.volume24hUsd6)}` : ""}</span></span></td>
            <td className="r num">{i.positionUsd6 ? fmtUsd6(i.positionUsd6) : <span className="muted">—</span>}</td>
          </tr>; })}</tbody>
        </table>
        {empty}
      </div>
      {selected && <SectionBoundary><Preview key={selected.assetId} item={selected} /></SectionBoundary>}
    </div> : <div className="card list mk-list">
      {shown.map(i => { const name = assetName(i.assetId, i.name); const stale = isStale(i.priceAt); return <button key={i.assetId} data-id={i.assetId} ref={observe} className="row mk-row" onClick={() => navigate(open(i.assetId))} onTouchStart={() => prefetchAsset(i.assetId)}>
        <Monogram name={name} icon={i.icon} tone={toneFor(i.assetId)} size={36} />
        <span className="row-main"><span className="row-title">{name} <IssuerTag issuer={i.issuer} /></span><span className="row-sub">{i.token}{i.priceUsd6 == null ? " · No live price" : isThin(i) ? <> · <span className="mk-thin">{copy.thin}</span></> : stale ? ` · ${ago(i.priceAt)}` : i.exchanges ? ` · ${i.exchanges} exchange${i.exchanges === 1 ? "" : "s"}` : ""}</span></span>
        <Spark values={i.spark} up={i.change24hBps == null ? null : i.change24hBps >= 0} />
        <span className="row-end"><span className={`row-value num ${stale || isThin(i) ? "muted" : ""}`}>{fmtPrice(i.priceUsd6)}</span><Pill bps={i.change24hBps} /></span>
      </button>; })}
      {empty}
    </div>)}
    <p className="fineprint mk-legal">{copy.legal}</p>
  </div>;
}

/** Laptop · the selected row: price, a 1D line, your position, and Buy / Sell. */
function Preview({ item }: { item: MarketItem }) {
  const { navigate } = useApp();
  const name = assetName(item.assetId, item.name);
  const c = useApi(`candles:${item.assetId}:1D`, () => api.candles(item.assetId, "1D"));
  const d = useApi(`market:${item.assetId}`, () => api.market(item.assetId));
  const pts = c.data?.candles.length ? sparkPoints(c.data.candles.map(k => k.c), 240, 70) : "";
  return <aside className="card mk-preview">
    <div className="mk-an"><Monogram name={name} icon={item.icon} tone={toneFor(item.assetId)} size={36} /><span><b>{name}</b><br /><span className="muted">{item.token}</span> <RouteTags issuer={item.issuer} venue={item.venue} chain={item.chain} /></span></div>
    <div><div className="mk-big num">{fmtPrice(item.priceUsd6)}</div><Pill bps={item.change24hBps} /> <span className="muted small">today</span></div>
    {pts ? <svg viewBox="0 0 240 70" className={`mk-mini ${item.change24hBps != null && item.change24hBps < 0 ? "dn" : "up"}`} aria-label="Price, last day"><polyline points={pts} /></svg> : <div className="skeleton" style={{ height: 70 }} />}
    {isThin(item) && <p className="callout small">{copy.thinHint}</p>}
    <dl className="mk-lines">
      {d.data?.position && <><div><dt>You own</dt><dd className="num">{d.data.position.qty} · {fmtUsd6(d.data.position.valueUsd6)}</dd></div>
        {d.data.position.pnlUsd6 != null && (() => { const s = signedUsd(d.data.position.pnlUsd6); return s ? <div><dt>Return</dt><dd className={`num ${s.cls}`}>{s.text}</dd></div> : null; })()}</>}
      <div><dt>Liquidity</dt><dd className="num">{depth(item.liquidityUsd6)}</dd></div>
      {item.volume24hUsd6 && <div><dt>24h volume</dt><dd className="num">{fmtCompact(item.volume24hUsd6)}</dd></div>}
      {item.exchanges != null && <div><dt>Exchanges</dt><dd className="num">{item.exchanges}</dd></div>}
    </dl>
    <div className="dock-row">
      {item.held && <button className="button secondary" onClick={() => navigate(`${open(item.assetId)}?trade=sell`)}>Sell</button>}
      <button className="button primary" onClick={() => navigate(`${open(item.assetId)}?trade=buy`)}>Buy</button>
    </div>
    <button className="link center" onClick={() => navigate(open(item.assetId))}>Open full page <ChevronRight size={15} /></button>
  </aside>;
}

// ─────────────────────────────── Asset page ───────────────────────────────

const RANGES: ChartRange[] = ["1D", "1W", "1M", "3M", "1Y", "ALL"];
const rangeWord: Record<ChartRange, string> = { "1D": "today", "1W": "past week", "1M": "past month", "3M": "past 3 months", "1Y": "past year", ALL: "all time" };

/** The chart ends at the live price, so the line and the big number agree. */
function withLive(candles: Candle[], live: string | null | undefined): Candle[] {
  const last = candles[candles.length - 1];
  if (!last || !live || bi(live) <= 0n) return candles;
  const v = bi(live);
  return [...candles.slice(0, -1), { ...last, c: live, h: bi(last.h) > v ? last.h : live, l: bi(last.l) < v ? last.l : live }];
}

export function MarketAsset({ id, trade, trades }: { id: string; trade?: "buy" | "sell"; trades?: boolean }) {
  const { navigate, back } = useApp();
  const wide = useMedia("(min-width: 900px)");
  const d = useApi(`market:${id}`, () => api.market(id));
  const p = useApi(`mprice:${id}`, () => api.marketPrices([id]), { pollMs: 10_000 });
  const [range, setRange] = useState<ChartRange>("1D");
  const [kind, setKind] = useState<"area" | "candles">("area");
  const c = useApi(`candles:${id}:${range}`, () => api.candles(id, range));
  const lastCandles = useRef<Candle[]>([]);
  if (c.data?.candles.length) lastCandles.current = c.data.candles;
  const [hover, setHover] = useState<Hover>(null);
  const [sheet, setSheet] = useState<"buy" | "sell" | null>(trade ?? null);
  const [allTrades, setAllTrades] = useState(!!trades);
  const [starred, setStarred] = useState(false);
  useEffect(() => setStarred(loadStarred().has(id)), [id]);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 5_000); return () => clearInterval(t); }, []);

  const md = d.data;
  const livePx = p.data?.prices[id];
  const price = livePx?.priceUsd6 ?? md?.priceUsd6 ?? null;
  const priceAt = livePx?.priceAt ?? md?.priceAt ?? null;
  const candles = useMemo(() => withLive(c.data?.candles.length ? c.data.candles : lastCandles.current, price), [c.data, price]);
  const name = assetName(id, md?.name);

  if (d.error && !md && (d.error.code === "NOT_FOUND" || d.error.code === "FEATURE_OFF")) {
    return <div className="page flow narrow"><FlowHead title="Markets" back="/markets" />
      <Empty title={copy.notListed} body="Only tokens we've verified on-chain are listed."><button className="button primary" onClick={() => navigate("/markets")}>Browse Markets</button></Empty></div>;
  }

  // Change for the chosen range: 24h from the server for 1D, else first open → live price.
  const rangeBps = range === "1D" ? (livePx?.change24hBps ?? md?.change24hBps ?? null)
    : candles.length > 1 && bi(candles[0].o) > 0n ? Number(((bi(price ?? candles[candles.length - 1].c) - bi(candles[0].o)) * 10_000n) / bi(candles[0].o)) : null;
  const shown = hover ? hover.c : price;
  const delta = (() => {
    if (hover && candles.length) { const first = bi(candles[0].o); return first > 0n ? Number(((bi(hover.c) - first) * 10_000n) / first) : null; }
    return rangeBps;
  })();
  const ch = change(delta);
  const toggleStar = () => { const s = loadStarred(); if (s.has(id)) s.delete(id); else s.add(id); saveStarred(s); setStarred(s.has(id)); haptic(5); };

  const priceBlock = <div className="mk-priceblock">
    {md ? <div className="mk-hero num">{shown ? fmtPrice(shown) : copy.priceUnavailable}</div> : <span className="skeleton" style={{ width: 180, height: 40 }} />}
    <div className="mk-sub">
      {ch && <span className={`mk-delta ${ch.cls}`}>{ch.text}</span>}
      <span className="muted">{hover ? new Date(hover.t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : rangeWord[range]}</span>
      {!hover && priceAt && Date.now() - new Date(priceAt).getTime() > 10_000 && <span className={`muted small ${isStale(priceAt) ? "warn" : ""}`}>· {isStale(priceAt) ? `Price from ${ago(priceAt)}` : `Updated ${ago(priceAt)}`}</span>}
    </div>
  </div>;

  const chart = <section className="card mk-chart" aria-label={`${name} price chart`}>
    {c.data?.reason === "not_enough_history" ? <div className="mk-chart-empty"><strong>{copy.noHistory}</strong></div>
      : c.data?.reason === "upstream" && !candles.length ? <div className="mk-chart-empty"><strong>{copy.chartDown}</strong><span>{copy.chartDownSub}</span></div>
      : candles.length > 1 ? <div className={c.loading ? "mk-chart-dim" : ""}><PriceChart candles={candles} kind={kind} onHover={setHover} height={wide ? 340 : 240} /></div>
      : <div className="skeleton chart-skel" />}
    <div className="mk-ranges" role="tablist" aria-label="Chart range">
      {RANGES.map(r => <button key={r} role="tab" aria-selected={range === r} className={range === r ? "on" : ""} onClick={() => { setRange(r); setHover(null); }}>{r === "ALL" ? "All" : r}</button>)}
      <button className="mk-kind" onClick={() => setKind(k => k === "area" ? "candles" : "area")} aria-label={`Show ${kind === "area" ? "candles" : "line"}`}>{kind === "area" ? "Candles" : "Line"}</button>
    </div>
    {c.data?.stale && candles.length > 1 && <p className="fineprint">Showing the last saved chart.</p>}
  </section>;

  const position = md?.position && <section className="card mk-pos">
    <div><span>You own</span><b className="num">{md.position.qty} {md.token}</b></div>
    <div><span>Value</span><b className="num">{fmtUsd6(md.position.valueUsd6)}</b></div>
    <div><span>Avg cost</span><b className="num">{bi(md.position.avgCostUsd6) > 0n ? fmtPrice(md.position.avgCostUsd6) : "—"}</b></div>
    <div><span>Return</span>{(() => { const s = signedUsd(md.position.pnlUsd6); return s ? <b className={`num ${s.cls}`}>{s.text}{md.position.pnlBps != null ? ` · ${fmtBps(md.position.pnlBps)}` : ""}</b> : <b>—</b>; })()}</div>
    <button className="link" onClick={() => navigate(`/holdings/${encodeURIComponent(id)}`)}>In Holdings <ChevronRight size={15} /></button>
  </section>;

  const stats = md && <section className="card mk-stats">
    <div><span>Liquidity</span><b className="num">{fmtCompact(md.liquidityUsd6)}</b></div>
    <div><span>24h volume</span><b className="num">{fmtCompact(md.volume24hUsd6)}</b></div>
    <div><span>Issuer</span><b><IssuerTag issuer={md.issuer} /></b></div>
    <div><span>Routed by</span><b><VenueTag venue="jupiter" /></b></div>
    <div className="wide"><span>Mint</span><button className="mono mk-copy" onClick={() => navigator.clipboard?.writeText(md.mint).catch(() => {})} aria-label="Copy mint address">{md.mint.slice(0, 4)}…{md.mint.slice(-4)} <Copy size={13} /></button></div>
    <div><span>Decimals</span><b className="num">{md.decimals}</b></div>
    <div><span>Chain</span><b><ChainTag chain="solana" /></b></div>
  </section>;

  // D47: every exchange this token trades on; liquidity and volume above are their sum.
  const exchanges = md && (md.exchanges?.length ?? 0) > 0 && <section className="block">
    <div className="block-head"><h2 className="h-section">Exchanges</h2></div>
    <div className="card exch-table">{md.exchanges!.map(e => <div key={e.key} className="exch-row">
      <span><VenueTag venue={e.key} /> <span className="muted">{e.pools} pool{e.pools === 1 ? "" : "s"}</span></span>
      <b className="num">{e.priceUsd6 ? fmtPrice(e.priceUsd6) : "—"}</b>
      <span className="sub">Liquidity {fmtCompact(e.liquidityUsd6)} · 24h vol {fmtCompact(e.volume24hUsd6)}{e.quotable ? "" : " · best route only"}</span>
    </div>)}</div>
    <p className="fineprint">Liquidity and volume count pools paired with USDC, USDT or SOL holding at least $1,000. Buys use the best price across all of them unless you pick one.{md.chartPool ? <> Chart: deepest pool on <a className="link-inline" href={md.chartPool.url} target="_blank" rel="noreferrer">{md.chartPool.dex} <ExternalLink size={12} /></a>.</> : null}</p>
  </section>;

  const about = md && <section className="mk-about">
    <p className="sub">Tracks {name}{md.ticker ? ` (${md.ticker})` : ""}. {md.issuer === "Ondo" ? "Issued by Ondo Global Markets on Solana." : "Issued by Backed as an xStock on Solana."} <a className="link-inline" href={md.links.mint} target="_blank" rel="noreferrer">Solscan <ExternalLink size={12} /></a></p>
    {isThin(md) && <p className="callout">{copy.thinHint}</p>}
    {md.usMarket !== "open" && <p className="callout">{usMarketCopy[md.usMarket]}. {copy.closedHint}</p>}
  </section>;

  const recent = md && md.recent.length > 0 && <section className="block" id="trades">
    <div className="block-head"><h2 className="h-section">Your trades</h2>
      {md.recent.length > RECENT_SHOWN && <button className="link" onClick={() => setAllTrades(true)}>View all {md.recent.length} <ChevronRight size={15} /></button>}</div>
    <div className="card list">{md.recent.slice(0, RECENT_SHOWN).map((t, i) => <button key={i} className="row" onClick={() => navigate(t.link)}>
      <span className="row-main"><span className="row-title">{tradeTitle(t, md.token)}</span>
        <span className="row-sub">{tradeWhen(t.at)} · {sourceWord[t.source]}{t.priceUsd6 ? ` · at ${fmtPrice(t.priceUsd6)}` : ""}{t.exchange ? ` · on ${t.exchange}` : ""}</span></span>
      <span className="row-end"><span className="row-value num">{fmtUsd6(t.amountUsd6)}</span></span><ChevronRight size={16} className="row-chev" />
    </button>)}</div>
    {md.recent.length <= RECENT_SHOWN && <button className="link center" onClick={() => setAllTrades(true)}>Details and explorer links <ChevronRight size={15} /></button>}
  </section>;

  const panel = md && <TradePanel d={md} mode={sheet ?? "buy"} setMode={m => setSheet(m)} livePrice={price} />;

  return <div className={`page mk-asset ${wide ? "wide" : "flow"}`}>
    <header className="mk-head">
      <button className="icon-btn" aria-label="Back" onClick={() => back("/markets")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7" /><path d="M19 12H5" /></svg></button>
      <Monogram name={name} icon={md?.icon} tone={toneFor(id)} size={40} />
      <div className="row-main"><h1 className="mk-title">{name}</h1><span className="row-sub">{md ? `${md.token} · Solana` : " "}</span></div>
      {md && md.usMarket !== "open" && wide && <span className={`mk-status ${md.usMarket}`}>{usMarketCopy[md.usMarket]}</span>}
      <button className={`icon-btn sm mk-star ${starred ? "on" : ""}`} aria-label={starred ? "Unstar" : "Star"} aria-pressed={starred} onClick={toggleStar}><Star size={18} /></button>
    </header>
    <ErrorState error={md ? null : d.error} onRetry={d.reload} />
    {wide && <SectionBoundary>{priceBlock}</SectionBoundary>}
    <div className={wide ? "mk-asset-grid" : ""}>
      <div className="mk-col">
        {!wide && <SectionBoundary>{priceBlock}</SectionBoundary>}
        <SectionBoundary>{chart}</SectionBoundary>
        {!wide && <SectionBoundary>{position}</SectionBoundary>}
        <SectionBoundary><LoanOptions assetId={id} /></SectionBoundary>
        <SectionBoundary>{stats}</SectionBoundary>
        <SectionBoundary>{exchanges}</SectionBoundary>
        <SectionBoundary>{about}</SectionBoundary>
        <SectionBoundary>{recent}</SectionBoundary>
        {!md && d.loading && <Skeleton h={160} />}
        <p className="fineprint mk-legal">{copy.legal}</p>
      </div>
      {wide && <div className="mk-side"><SectionBoundary>{position}</SectionBoundary><SectionBoundary><div className="card mk-panel">{panel}</div></SectionBoundary></div>}
    </div>
    {!wide && md && <div className="mk-dock">
      {freeQtyOf(md) > 0 && <button className="button secondary" onClick={() => setSheet("sell")}>Sell</button>}
      <button className="button primary" disabled={!md.tradable.buy} onClick={() => setSheet("buy")}>{md.tradable.buy ? "Buy" : md.tradable.reason === "relay_off" ? copy.relayOff : copy.notTradable}</button>
    </div>}
    {!wide && <Sheet open={!!sheet && !!md} onClose={() => setSheet(null)} title={`${sheet === "sell" ? "Sell" : "Buy"} ${name}`}>{panel}</Sheet>}
    <Sheet open={allTrades && !!md} onClose={() => setAllTrades(false)} title={`Your ${md?.token ?? name} trades`}>
      {md && <TradeLog trades={md.recent} token={md.token} onOpen={l => { setAllTrades(false); navigate(l); }} />}
    </Sheet>
  </div>;
}

const RECENT_SHOWN = 5;
const sourceWord: Record<MarketTrade["source"], string> = { jar: "From jar", market: "Market", holding: "From Holdings" };
const tradeTitle = (t: MarketTrade, token: string) => `${t.kind === "buy" ? "Bought" : "Sold"} ${t.qty} ${token}`;
const tradeWhen = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Every trade with its exact time, price, amount and the on-chain links. */
function TradeLog({ trades, token, onOpen }: { trades: MarketTrade[]; token: string; onOpen: (link: string) => void }) {
  return <ul className="trade-log">{trades.map((t, i) => <li key={i} className="card trade-item">
    <div className="trade-top"><b>{tradeTitle(t, token)}</b><b className="num">{fmtUsd6(t.amountUsd6)}</b></div>
    <dl className="mk-lines">
      <div><dt>{t.kind === "buy" ? "Started" : "Placed"}</dt><dd>{new Date(t.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</dd></div>
      {t.doneAt && <div><dt>Settled</dt><dd>{new Date(t.doneAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</dd></div>}
      {t.priceUsd6 && <div><dt>Price</dt><dd className="num">{fmtPrice(t.priceUsd6)} per {token}</dd></div>}
      <div><dt>Source</dt><dd>{sourceWord[t.source]}</dd></div>
      <div><dt>Exchange</dt><dd>{t.exchange ?? "Best price (any exchange)"}</dd></div>
    </dl>
    <div className="trade-links">
      {t.txs?.arc && <a className="fineprint" href={t.txs.arc} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Arc explorer</a>}
      {t.txs?.solana && <a className="fineprint" href={t.txs.solana} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Solscan</a>}
      <button className="fineprint link-btn" onClick={() => onOpen(t.link)}>Status <ChevronRight size={14} /></button>
    </div>
  </li>)}</ul>;
}

/** Fee and network lines shared by buy and sell. */
function CostLines({ fee, amountUsd6, network, gas }: { fee: string; amountUsd6: string; network?: NetworkFees; gas?: { title: string; sub: string; onOpen: () => void } }) {
  return <>
    <div><dt>Swap fee</dt><dd className="num" title="Pool fee and price impact, measured from a live round-trip quote">{fmtFee(fee, amountUsd6)}</dd></div>
    {network?.arcUsd6 && BigInt(network.arcUsd6) > 0n && <div><dt>Arc network</dt><dd className="num">{BigInt(network.arcUsd6) < 10_000n ? "Under $0.01" : `≈ ${fmtUsd6(network.arcUsd6)}`} from your Arc USDC</dd></div>}
    <div><dt>Solana network</dt><dd>{gas ? <button type="button" className="link-inline" onClick={gas.onOpen} aria-label={`Solana gas: ${gas.title}. Change`} style={{ textAlign: "right" }}>{gas.title} <ChevronRight size={14} aria-hidden="true" /><br /><span className="fineprint">{gas.sub}</span></button>
      : network?.solanaPaidBy === "buyer" ? "You pick at signing: USDC, SOL or gasless" : "Paid by Ownback"}</dd></div>
  </>;
}

// ─────────────────────────────── Trade panel ───────────────────────────────

const BUY_CHIPS = ["5", "10", "25", "50"];
const PCTS = [25, 50, 75, 100] as const;
type ChipMode = "usd" | "pct";
const CHIP_PREF = "ob:chips";
const loadChipMode = (): ChipMode => { try { return localStorage.getItem(CHIP_PREF) === "pct" ? "pct" : "usd"; } catch { return "usd"; } };

/** Quick amounts: fixed dollars or a share of what you can spend, one tap to switch (remembered). */
function AmountChips({ amt, setAmt, maxUsd6, disabled }: { amt: string; setAmt: (v: string) => void; maxUsd6: string; disabled: boolean }) {
  const [mode, setMode] = useState<ChipMode>("usd");
  useEffect(() => setMode(loadChipMode()), []);
  const flip = () => { const m: ChipMode = mode === "usd" ? "pct" : "usd"; setMode(m); try { localStorage.setItem(CHIP_PREF, m); } catch { /* memory only */ } };
  const usd6 = dollarsToUsd6(amt);
  const tooSmall = BigInt(maxUsd6) < MIN_BUY_USD6;
  return <div className="mk-chips-row">
    {mode === "usd"
      ? BUY_CHIPS.map(v => <button key={v} className={`chip sm ${amt === `${v}.00` ? "on" : ""}`} disabled={disabled} onClick={() => setAmt(`${v}.00`)}>${v}</button>)
      : PCTS.slice(0, 3).map(p => { const v = pctOfUsd6(maxUsd6, p); return <button key={p} className={`chip sm ${usd6 === v ? "on" : ""}`} disabled={disabled || BigInt(v) < MIN_BUY_USD6} onClick={() => setAmt(usd6ToDollarsInput(v))} title={fmtUsd6(v)}>{p}%</button>; })}
    <button className={`chip sm ${usd6 === maxUsd6 ? "on" : ""}`} disabled={disabled || tooSmall} onClick={() => setAmt(usd6ToDollarsInput(maxUsd6))}>Max</button>
    <button className="chip sm chip-mode" disabled={disabled} onClick={flip} aria-label={mode === "usd" ? "Show percent of balance" : "Show dollar amounts"}>{mode === "usd" ? "%" : "$"}</button>
  </div>;
}
const QUOTE_EVERY_S = 15;

/** Stock locked in a loan can't be sold. */
const freeQtyOf = (d: MarketDetail) => Number(d.position?.freeQty ?? d.position?.qty ?? 0);

function TradePanel({ d, mode, setMode, livePrice }: { d: MarketDetail; mode: "buy" | "sell"; setMode: (m: "buy" | "sell") => void; livePrice: string | null }) {
  const canSell = freeQtyOf(d) > 0;
  return <div className="mk-trade">
    <div className="segmented" role="tablist" aria-label="Buy or sell">
      <button role="tab" aria-selected={mode === "buy"} className={mode === "buy" ? "on" : ""} onClick={() => setMode("buy")}>Buy</button>
      <button role="tab" aria-selected={mode === "sell"} className={mode === "sell" ? "on" : ""} disabled={!canSell} onClick={() => setMode("sell")}>Sell</button>
    </div>
    {mode === "sell" && canSell ? <SellForm d={d} livePrice={livePrice} /> : <BuyForm d={d} livePrice={livePrice} />}
  </div>;
}

/** Re-runs `fn` when `key` changes (after `ms` quiet) and every `everyS` seconds while `enabled`. Returns seconds to next refresh. */
function useDebouncedQuote(key: string, enabled: boolean, fn: () => void, ms = 250, everyS = QUOTE_EVERY_S) {
  const f = useRef(fn); f.current = fn;
  const [left, setLeft] = useState(everyS);
  useEffect(() => {
    if (!enabled) return;
    const t = setTimeout(() => { f.current(); setLeft(everyS); }, ms);
    return () => clearTimeout(t);
  }, [key, enabled, ms, everyS]);
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setLeft(s => { if (s <= 1) { if (document.visibilityState === "visible") f.current(); return everyS; } return s - 1; }), 1000);
    return () => clearInterval(t);
  }, [enabled, everyS]);
  return left;
}

function BuyForm({ d, livePrice }: { d: MarketDetail; livePrice: string | null }) {
  const { navigate } = useApp();
  const [amt, setAmt] = useState("10.00");
  const [review, setReview] = useState<MarketBuyReview | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [phase, setPhase] = useState<"idle" | "starting" | "review" | "arc" | "submitting">("idle");
  const [arcPlan, setArcPlan] = useState<{ batchId: string; action: Extract<SignableAction, { kind: "evm_calls" }> } | null>(null);
  const [steps, setSteps] = useState<StepUpdate[]>([]);
  const [err, setErr] = useState<ReactNode>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ex, setEx] = useState<ExchangePick>(BEST);
  const [comparing, setComparing] = useState(false);
  const usd6 = dollarsToUsd6(amt);
  const max = bi(d.funds.maxBuyUsd6);
  const local: ReactNode = !amt.trim() ? null
    : usd6 == null ? copy.enterAmount
    : bi(usd6) < MIN_BUY_USD6 ? copy.minBuy
    : bi(usd6) > max ? <>{copy.haveFree(fmtUsd6(max))} <button className="link-inline" onClick={() => navigate("/funds")}>Add funds</button></> : null;
  const valid = !!usd6 && !local;
  const idle = phase === "idle";

  const seq = useRef(0);
  const quote = useCallback(async () => {
    if (!usd6) return;
    const n = ++seq.current; // only the newest answer may land
    setQuoting(true);
    try { const r = await api.marketBuyReview(d.assetId, usd6); if (n === seq.current) { setReview(r); setErr(null); } }
    catch (e) {
      if (n !== seq.current) return;
      const code = codeOf(e); const det = e instanceof ApiError ? (e.details as Record<string, string> | undefined) : undefined;
      setReview(null);
      setErr(code === "UPSTREAM" ? copy.noRoute : code === "INSUFFICIENT_FREE" && det?.availableUsd6 ? copy.haveFree(fmtUsd6(det.availableUsd6)) : code === "RATE_LIMITED" ? errorCopy(code) : errorCopy(code));
    } finally { if (n === seq.current) setQuoting(false); }
  }, [d.assetId, usd6]);
  const left = useDebouncedQuote(`${usd6}`, valid && idle && d.tradable.buy, quote);

  const row = review?.row;
  const feesHigh = row && !row.selectable && row.reason === "fees_high";
  const noVenue = row && !row.selectable && row.reason === "no_venue";
  const fresh = review && usd6 && review.row.amountUsd6 === usd6;
  // D50: pick how Solana gas is paid here, before Buy; tapping Buy is the go-ahead to sign with it.
  const [gas, setGas] = useState<FeeMode | null>(null);
  const [gasOpen, setGasOpen] = useState(false);
  const [lastGas, setLastGas] = useState<FeeMode | null>(null);
  useEffect(() => { try { const m = localStorage.getItem(FEE_MODE_KEY); if (m === "usdc" || m === "sol" || m === "gasless") setLastGas(m); } catch { /* memory only */ } }, []);
  const fo = useApi(row && fresh && row.selectable ? `feeopt:${d.assetId}:${row.amountUsd6}` : null, () => api.feeOptions(d.assetId, row!.amountUsd6));
  const gasViews = fo.data && row ? feeModeViews(fo.data, { [d.assetId]: row.amountUsd6 }) : null;
  const usable = (m: FeeMode | null) => gasViews?.find(v => v.mode === m && v.available);
  const gasView = usable(gas) ?? usable(lastGas) ?? gasViews?.find(v => v.available); // their pick, else last used, else the first that works
  const pickGas = (m: FeeMode | "legacy") => { if (m === "legacy") return; haptic(5); setGas(m); setLastGas(m); try { localStorage.setItem(FEE_MODE_KEY, m); } catch { /* memory only */ } };
  const fail = (e: unknown) => {
    const code = codeOf(e);
    setPhase("idle"); setArcPlan(null);
    if (code === "QUOTE_EXPIRED" || code === "PRICE_MOVED") { setNote(copy.priceMoved); void quote(); return; }
    if (code === "VALIDATION" && (e as ApiError).details && ((e as ApiError).details as { reason?: string }).reason === "exchange_not_offered") setEx(BEST);
    setErr(code === "CHALLENGE_FAILED" ? copy.cancelled : code === "KEEPER_DISABLED" ? copy.relayOff : errorCopy(code));
  };
  const go = (batchId: string) => { if (gasView) gasForBatch.set(batchId, gasView.mode); navigate(`/buy/${batchId}`); refreshAll(); };
  const buy = async () => {
    if (!review) return;
    setErr(null); setNote(null); setSteps([]); setPhase("starting");
    try {
      const start = await api.buy(review.quoteId, undefined, ex.key !== "best" ? { [review.row.assetId]: ex.key } : undefined);
      if (start.action?.kind === "evm_calls" && !isNoopAction(start.action)) { setArcPlan({ batchId: start.batchId, action: start.action }); setPhase("review"); return; }
      if (start.action) { setPhase("arc"); const s = await signAction(start.action); setPhase("submitting"); await api.buyArcSubmitted(start.batchId, s.txHash!); }
      go(start.batchId);
    } catch (e) { fail(e); }
  };
  const runArc = async () => {
    if (!arcPlan) return;
    setErr(null); setPhase("arc");
    try {
      const signed = await signAction(arcPlan.action, { headless: true, onStep: st => setSteps(prev => [...prev.filter(x => x.index !== st.index), st].sort((a, b) => a.index - b.index)) });
      setPhase("submitting");
      await api.buyArcSubmitted(arcPlan.batchId, signed.txHash!);
      go(arcPlan.batchId);
    } catch (e) { fail(e); }
  };
  const arcLabels = arcPlan ? arcPlan.action.calls.map((_, i) => arcPlan.action.labels?.[i] ?? `Step ${i + 1}`) : [];
  const arcDone = steps.filter(x => x.state === "done").length;
  const phaseLabel = phase === "starting" ? "Preparing…" : phase === "review" ? "Waiting for your approval…" : phase === "arc" ? "Signing on Arc…" : phase === "submitting" ? "Checking Arc receipt…" : null;

  if (!d.tradable.buy) return <p className="error left" role="alert">{d.tradable.reason === "relay_off" ? copy.relayOff : copy.noRoute}</p>;

  return <div className="mk-form">
    <label className="mk-amount" htmlFor="mk-buy-amt"><span className="sr-only">Amount in US dollars</span>
      <span className="mk-cur">$</span><input id="mk-buy-amt" inputMode="decimal" autoComplete="off" value={amt} disabled={!idle} onChange={e => { setAmt(e.target.value.replace(/[^\d.]/g, "")); setNote(null); }} />
    </label>
    <p className={`mk-est num ${row && fresh ? "" : "muted"}`}>{row && fresh && row.selectable ? `≈ ${row.estQty} ${row.token ?? d.token}`
      : valid && estQty(usd6, livePrice) ? `≈ ${estQty(usd6, livePrice)} ${d.token}` : quoting ? "Getting a price…" : " "}</p>
    <AmountChips amt={amt} setAmt={v => { setAmt(v); setNote(null); }} maxUsd6={d.funds.maxBuyUsd6} disabled={!idle} />
    <p className="fineprint mk-avail">{fmtUsd6(d.funds.maxBuyUsd6)} available to buy with</p>
    {local && <p className="error left" role="alert">{local}</p>}
    {!local && row && fresh && <dl className="mk-lines">
      <div><dt>Price</dt><dd className="num">{fmtPrice(row.price.usd6PerUnit)} per {row.token ?? d.token}</dd></div>
      {row.minQty && row.minQty !== "0" && <div><dt>Least you get</dt><dd className="num">{row.minQty} {row.token ?? d.token}</dd></div>}
      <CostLines fee={row.fees.totalUsd6} amountUsd6={row.amountUsd6} network={bi(review!.funding.bridgeUsd6) > 0n ? review!.network : { solanaPaidBy: review!.network?.solanaPaidBy ?? "buyer" }}
        gas={gasView ? { title: gasView.title, sub: gasView.sub, onOpen: () => setGasOpen(true) } : gasViews ? { title: "No way to pay gas right now", sub: "Tap to see why", onOpen: () => setGasOpen(true) } : undefined} />
      <div><dt>Pays from</dt><dd className="num">{bi(review!.funding.bridgeUsd6) > 0n
        ? `${fmtUsd6((bi(review!.totalUsd6) - bi(review!.funding.bridgeUsd6)).toString())} Solana + ${fmtUsd6(review!.funding.bridgeUsd6)} from Arc` : "Your Solana USDC"}</dd></div>
      <div><dt>Lands in</dt><dd>Your Solana wallet</dd></div>
    </dl>}
    {!local && row && fresh && row.selectable && <ExchangeLine pick={ex} route={row.route} unit={row.token ?? d.token} disabled={!idle} prefetch={{ assetId: d.assetId, side: "buy", amount: usd6, eager: true }} onOpen={() => setComparing(true)} />}
    {usd6 && <CompareExchanges open={comparing} onClose={() => setComparing(false)} assetId={d.assetId} side="buy" amount={usd6} token={d.token} value={ex.key} onPick={p => { haptic(5); setEx(p); }} />}
    {feesHigh && <p className="error left" role="alert">{copy.feesOver(fmtBps(row!.fees.pctBps))} <button className="link-inline" onClick={() => navigate("/settings")}>Change fee limit</button></p>}
    {noVenue && <p className="error left" role="alert">{copy.noRoute}</p>}
    {err && <p className="error left" role="alert">{err}</p>}
    {note && <p className="callout">{note}</p>}
    {valid && idle && review && <div className="live small"><Ring value={(left / QUOTE_EVERY_S) * 100} size={22} stroke={3} /><span>New price in <b className="num">{left} s</b></span></div>}
    <div className="dock">
      {phaseLabel ? <button className="button primary full lg" disabled><Spinner /> {phaseLabel}</button>
        : valid && row?.selectable && fresh ? <ConfirmAction label={`Buy ${fmtUsd6(usd6)}`} onConfirm={buy} />
        : <button className="button primary full lg" disabled>{quoting ? <><Spinner /> Getting a price…</> : `Buy ${usd6 ? fmtUsd6(usd6) : ""}`}</button>}
      <p className="fineprint center"><ShieldCheck size={14} /> You sign every step. Nothing moves without you.</p>
    </div>
    <Sheet open={gasOpen} onClose={() => setGasOpen(false)} title="Solana gas">
      <FeePicker views={gasViews} loading={fo.loading} error={!!fo.error} onReload={fo.reload} value={gasView?.mode ?? null} suggested={lastGas} disabled={false} onPick={pickGas} />
      <div className="dock"><button className="button primary full lg" onClick={() => setGasOpen(false)}>Done</button></div>
    </Sheet>
    <Sheet open={!!arcPlan} onClose={() => { if (phase === "review") { setArcPlan(null); setPhase("idle"); } }} title={`Approve ${arcLabels.length} step${arcLabels.length > 1 ? "s" : ""} on Arc`}>
      <RouteStrip running={phase !== "review"} done={arcDone === arcLabels.length && arcLabels.length > 0} />
      <p className="sub">Moves {fmtUsd6(review?.funding.bridgeUsd6)} of your Arc USDC to your own Solana wallet, then buys {d.token}. You approve once here; your wallet then signs each step in order.</p>
      <ArcPlan labels={arcLabels} steps={steps} />
      {phase === "review" ? <div className="dock">
        <button className="button primary full lg" onClick={() => { haptic(10); void runArc(); }}>Approve and start <ArrowRight size={18} /></button>
        <button className="button quiet full" onClick={() => { setArcPlan(null); setPhase("idle"); }}>Cancel</button>
      </div> : <div className="dock"><button className="button primary full lg" disabled><Spinner /> {phase === "submitting" ? "Checking Arc receipt…" : `Step ${Math.min(arcDone + 1, arcLabels.length)} of ${arcLabels.length}…`}</button></div>}
    </Sheet>
  </div>;
}

/** Does this review answer the size on screen? A stale one must never be signed. */
function answers(r: SellReview | null, size: SellSize | null): boolean {
  if (!r || !size) return false;
  if (!r.request) return true; // older API: trust the sequence guard
  if (size.pct) return r.request.pct === String(size.pct);
  if (size.usd6) return r.request.usd6 === size.usd6;
  return r.request.qty === size.qty;
}

function SellForm({ d, livePrice }: { d: MarketDetail; livePrice: string | null }) {
  const { navigate } = useApp();
  const [by, setBy] = useState<"usd" | "qty">("usd");
  const [input, setInput] = useState("");
  const [pct, setPct] = useState<SellSize["pct"]>(50);
  const [review, setReview] = useState<SellReview | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [phase, setPhase] = useState<"idle" | "building" | "signing" | "submitting">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [ex, setEx] = useState<ExchangePick>(BEST);
  const [comparing, setComparing] = useState(false);
  const [routeChanged, setRouteChanged] = useState(false);
  const held = d.position?.freeQty ?? d.position?.qty ?? "0";
  const heldUsd6 = d.position?.freeValueUsd6 ?? d.position?.valueUsd6 ?? "0";
  const typedUsd6 = by === "usd" ? dollarsToUsd6(input) : null;
  const typedQty = by === "qty" && /^\d*\.?\d+$/.test(input.trim()) ? input.trim() : null;
  // Checked here at once, before any quote: more than you hold, or nothing at all.
  const overQty = typedQty != null && Number(typedQty) > Number(held); // display check only; the server re-checks in base units
  const local = pct ? null
    : by === "qty" && input.trim() && !typedQty ? copy.enterAmount
    : overQty ? copy.haveQty(held, d.token)
    : by === "usd" && input.trim() && !typedUsd6 ? copy.enterAmount : null;
  const size: SellSize | null = local ? null : pct ? { pct }
    : typedUsd6 && BigInt(typedUsd6) > 0n ? { usd6: typedUsd6 }
    : typedQty && Number(typedQty) > 0 ? { qty: typedQty } : null;
  const key = JSON.stringify(size);
  const seq = useRef(0);
  const quote = useCallback(async () => {
    if (!size) return;
    const n = ++seq.current; // only the newest answer may land
    setQuoting(true);
    try { const r = await api.sellsReview(d.assetId, size); if (n === seq.current) { setReview(r); setErr(null); } }
    catch (e) { if (n !== seq.current) return; setReview(null); const code = codeOf(e); setErr(code === "VALIDATION" && d.position ? copy.haveQty(held, d.token) : code === "UPSTREAM" ? copy.noRoute : errorCopy(code)); }
    finally { if (n === seq.current) setQuoting(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.assetId, key]);
  const left = useDebouncedQuote(key, !!size && phase === "idle", quote);
  const fresh = answers(review, size);
  // Instant estimate at the live price while the real quote is on its way.
  const instant = pct ? null
    : typedUsd6 ? (estQty(typedUsd6, livePrice) ? `≈ ${estQty(typedUsd6, livePrice)} ${d.token}` : null)
    : typedQty ? (qtyValueUsd6(typedQty, livePrice) ? `≈ ${fmtUsd6(qtyValueUsd6(typedQty, livePrice))}` : null) : null;
  const capped = fresh && review && typedUsd6 && review.qty === review.heldQty && BigInt(typedUsd6) > BigInt(review.estUsdcUsd6);
  const sell = async (pick = ex) => {
    if (!review || !fresh) return;
    setErr(null); setPhase("building");
    try {
      const start = await api.sell(d.assetId, review.qty, "market", pick.key);
      if (start.action) { setPhase("signing"); const s = await signAction(start.action); setPhase("submitting"); await api.sellSubmit(start.sellId, s.signedTx!); }
      refreshAll(); navigate(`/sell/${start.sellId}`);
    } catch (e) {
      const code = codeOf(e); setPhase("idle");
      if (code === "ROUTE_CHANGED") { setRouteChanged(true); return; }
      if (code === "VALIDATION") setEx(BEST);
      setErr(code === "CHALLENGE_FAILED" ? copy.cancelled : errorCopy(code)); void quote();
    }
  };
  const label = phase === "building" ? "Getting the best route…" : phase === "signing" ? "Approve in wallet…" : phase === "submitting" ? "Confirming on Solana…" : null;
  const pnl = signedUsd(review?.pnlUsd6);
  const switchTo = (m: "usd" | "qty") => {
    if (m === by) return;
    // Carry the current size across, from the quote when it matches, else from the live price.
    const carry = m === "usd"
      ? (fresh && review ? usd6ToDollarsInput(review.estUsdcUsd6) : typedQty && qtyValueUsd6(typedQty, livePrice) ? usd6ToDollarsInput(qtyValueUsd6(typedQty, livePrice)!) : "")
      : (fresh && review ? review.qty : typedUsd6 ? estQty(typedUsd6, livePrice) ?? "" : "");
    setBy(m); setPct(undefined); setInput(carry);
  };
  return <div className="mk-form">
    <div className="segmented sm" role="tablist" aria-label="Sell by">
      <button role="tab" aria-selected={by === "usd"} className={by === "usd" ? "on" : ""} onClick={() => switchTo("usd")}>$ amount</button>
      <button role="tab" aria-selected={by === "qty"} className={by === "qty" ? "on" : ""} onClick={() => switchTo("qty")}>Quantity</button>
    </div>
    <label className="mk-amount" htmlFor="mk-sell-amt"><span className="sr-only">{by === "usd" ? "Dollars to sell" : `${d.token} to sell`}</span>
      {by === "usd" && <span className="mk-cur">$</span>}
      <input id="mk-sell-amt" inputMode="decimal" autoComplete="off" disabled={phase !== "idle"}
        value={pct ? (by === "usd" ? (review && fresh ? usd6ToDollarsInput(review.estUsdcUsd6) : "") : review && fresh ? review.qty : "") : input}
        placeholder={pct ? "…" : by === "usd" ? "0.00" : "0"} onChange={e => { setPct(undefined); setInput(e.target.value.replace(/[^\d.]/g, "")); }} />
      {by === "qty" && <span className="mk-cur">{d.token}</span>}
    </label>
    <p className={`mk-est num ${fresh ? "" : "muted"}`}>{fresh && review ? `${review.qty} of your ${review.heldQty} ${d.token} · ≈ ${fmtUsd6(review.estUsdcUsd6)}` : instant ?? (quoting ? "Getting a price…" : `You have ${held} ${d.token} · ${fmtUsd6(heldUsd6)}`)}</p>
    <div className="mk-chips-row">{PCTS.map(p => <button key={p} className={`chip sm ${pct === p ? "on" : ""}`} disabled={phase !== "idle"} onClick={() => setPct(p)}>{p === 100 ? "Max" : `${p}%`}</button>)}</div>
    {local && <p className="error left" role="alert">{local}</p>}
    {capped && <p className="callout">That's more than you hold, so this sells all of it.</p>}
    {review && <dl className={`mk-lines ${fresh ? "" : "stale"}`} aria-busy={!fresh}>
      <div><dt>You get</dt><dd className="num">≈ {fmtUsd6(review.estUsdcUsd6)} USDC</dd></div>
      {review.minUsdcUsd6 && <div><dt>Least you get</dt><dd className="num">{fmtUsd6(review.minUsdcUsd6)} USDC</dd></div>}
      <div><dt>Price</dt><dd className="num">{fmtPrice(review.execPriceUsd6 ?? livePrice)} per {d.token}</dd></div>
      <CostLines fee={review.fees.totalUsd6} amountUsd6={review.estUsdcUsd6} network={review.network} />
      {pnl && <div><dt>Return on this part</dt><dd className={`num ${pnl.cls}`}>{pnl.text}</dd></div>}
    </dl>}
    {review && fresh && <ExchangeLine pick={ex} unit="USDC" disabled={phase !== "idle"} prefetch={{ assetId: d.assetId, side: "sell", amount: review.amountRaw, eager: true }} onOpen={() => setComparing(true)} />}
    {review && <CompareExchanges open={comparing} onClose={() => setComparing(false)} assetId={d.assetId} side="sell" amount={review.amountRaw} token={d.token} value={ex.key} onPick={p => { haptic(5); setEx(p.key === "best" ? BEST : { ...p, out: p.out ? fmtUsd6(p.out).replace(/^\$/, "") : undefined }); }} />}
    <Sheet open={routeChanged} onClose={() => setRouteChanged(false)} title="Route changed">
      <p className="sub">{ex.label} can't fill this sell at a fair price any more. Nothing was sold.</p>
      <div className="dock">
        <button className="button primary full lg" onClick={() => { setRouteChanged(false); setEx(BEST); void sell(BEST); }}>Sell at the best price <ArrowRight size={18} /></button>
        <button className="button quiet full" onClick={() => setRouteChanged(false)}>Not now</button>
      </div>
    </Sheet>
    {err && <p className="error left" role="alert">{err}</p>}
    {review && fresh && phase === "idle" && <div className="live small"><Ring value={(left / QUOTE_EVERY_S) * 100} size={22} stroke={3} /><span>New price in <b className="num">{left} s</b></span></div>}
    <p className="fineprint">{copy.sellNote}</p>
    <div className="dock">
      {label ? <button className="button primary full lg" disabled><Spinner /> {label}</button>
        : review && fresh ? <ConfirmAction label={`Sell ${review.qty} ${d.token} · ${fmtUsd6(review.estUsdcUsd6)}`} onConfirm={() => sell()} />
        : <button className="button primary full lg" disabled>{quoting || (size && !fresh) ? <><Spinner /> Getting a price…</> : "Sell"}</button>}
    </div>
  </div>;
}

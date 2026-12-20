"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Check, ChevronRight, Copy, ExternalLink, RefreshCw, Send, Share2, ShieldCheck, Zap } from "lucide-react";
import { useApp } from "../app-context";
import { Coin3D, ConfirmAction, GlassJar, Monogram, PriceTag, Ring, RouteStrip, Sheet, Spinner, StepIcon, haptic } from "../ui";
import { Empty, ErrorState, Skeleton, SkeletonList } from "../states";
import { api, ApiError, type BuyEntry, type BuyOption, type BuyProgress, type BuyRow, type FeeMode, type Jar, type SignableAction } from "../../lib/api";
import { FEE_MODE_KEY, feeErrorCopy, feeModeViews, gasForBatch, type FeeModeView } from "../../lib/fee-modes";
import { fmtBps, fmtCompact } from "../../lib/markets";
import { RouteTags, TagLegend } from "../venue-tags";
import { BEST, CompareExchanges, ExchangeLine, type ExchangePick } from "../compare-exchanges";
import { useApi, refreshAll } from "../../lib/use-api";
import { arcStepWhy, errorCopy, pipelineCopy } from "../../lib/copy";
import { isNoopAction, signAction, type StepUpdate } from "../../lib/sign-action";
import { assetName, toneFor } from "../../lib/assets";
import { fmtUsd6, pct } from "../../lib/money";
import { dollarsToUsd6, usd6ToDollarsInput } from "../../lib/amounts";
import { FlowHead } from "./home";
import { HeaderActions } from "../header-actions";
import { marketsOn } from "../../lib/flags";

export { dollarsToUsd6, usd6ToDollarsInput };

/** Safe BigInt for Usd6 fields — never throw in render (ScreenBoundary → "couldn't load this"). */
const bi = (v: string | number | bigint | null | undefined) => {
  try { return BigInt(v ?? 0); } catch { return 0n; }
};

export function Jars() {
  const { navigate } = useApp();
  const j = useApi("jars", api.jars);
  const [sheet, setSheet] = useState<Jar | null>(null);
  const press = useRef<ReturnType<typeof setTimeout>>(undefined);
  const jars = j.data?.jars ?? [];
  const ready = jars.filter(x => x.state === "ready"), other = jars.filter(x => x.state !== "ready");
  const readyTotal = ready.reduce((s, x) => s + bi(x.amountUsd6), 0n);
  // D40: saves aren't capped by the balance, so the shortfall shows here, before a buy.
  const home = useApi("home", api.home);
  const wallet = home.data ? bi(home.data.balance.usdc.freeUsd6) : null;
  const short = wallet != null && readyTotal > wallet ? readyTotal - wallet : 0n;
  const holdStart = (x: Jar) => { press.current = setTimeout(() => { haptic(14); setSheet(x); }, 450); };
  const holdEnd = () => clearTimeout(press.current);

  const reviewOne = (x: Jar) =>
    `/buy/review?asset=${encodeURIComponent(x.assetId)}&amount=${encodeURIComponent(x.amountUsd6)}`;

  const card = (x: Jar) => {
    const p = pct(bi(x.amountUsd6), bi(x.readyMinUsd6)); const isReady = x.state === "ready";
    const name = assetName(x.assetId, x.name);
    const left = bi(x.readyMinUsd6) - bi(x.amountUsd6);
    return <button key={x.assetId} className={`jar-card ${isReady ? "ready" : ""}`}
      onClick={() => (isReady ? navigate(reviewOne(x)) : setSheet(x))}
      onPointerDown={() => holdStart(x)} onPointerUp={holdEnd} onPointerLeave={holdEnd}
      onContextMenu={e => { e.preventDefault(); setSheet(x); }}
      aria-label={`${name} jar, ${fmtUsd6(x.amountUsd6)}. ${isReady ? "Ready, tap to buy" : "Filling"}. Long-press for options`}>
      <GlassJar pct={p} ready={isReady} size={84} icon={x.icon} name={name} tone={toneFor(x.assetId)} />
      <span className="jar-name">{name}</span>
      <PriceTag token={x.token} usd6={x.price?.usd6PerUnit} />
      <span className={`jar-amt ${fmtUsd6(x.amountUsd6).length > 9 ? "long" : ""}`}>{fmtUsd6(x.amountUsd6)}</span>
      <span className={`jar-state ${isReady ? "pos" : ""}`}>{isReady ? "Ready · tap to buy" : x.state === "no_venue" ? "Buys when available" : `Filling · ${fmtUsd6(left > 0n ? left : 0n)} to go`}</span>
    </button>;
  };

  return <div className="page">
    <header className="page-head"><div><p className="kicker">Set aside for each company</p><h1 className="h-page">Jars</h1></div>
      <div className="head-end"><button className="link" onClick={() => navigate("/settings")}>Capacity {fmtUsd6(jars[0]?.readyMinUsd6 ?? "5000000")} <ChevronRight size={15} /></button><HeaderActions items={["funds", "activity"]} /></div></header>
    <p className="lede left">Each purchase fills a jar per company. A jar at your capacity is ready to buy, and you can buy any jar sooner. Nothing buys without your OK.</p>
    <ErrorState error={j.error} onRetry={j.reload} />
    {j.loading && <div className="jar-grid block">{[0, 1, 2].map(i => <Skeleton key={i} h={200} />)}</div>}
    {j.data && !jars.length && <Empty title="No jars yet" body="Confirm a purchase and its share lands in a jar for each company.">
      <button className="button primary" onClick={() => navigate("/add")}>Add a purchase</button>
    </Empty>}

    {short > 0n && <div className="insight jar-short"><span>{fmtUsd6(wallet)} free. Add {fmtUsd6(short)} to buy all ready jars.</span><button className="button sm secondary" onClick={() => navigate("/funds")}>Add funds</button></div>}
    {!!ready.length && <section className="block">
      <div className="block-head"><h2 className="h-section"><Zap size={16} /> {ready.length} ready to buy</h2><strong className="num">{fmtUsd6(readyTotal)}</strong></div>
      <div className="jar-grid">{ready.map(card)}</div>
    </section>}
    {!!other.length && <section className="block">
      <div className="block-head"><h2 className="h-section">Filling</h2><span className="sub">Long-press a jar for options</span></div>
      <div className="jar-grid">{other.map(card)}</div>
    </section>}

    {!!ready.length && <div className="dock sticky">
      <button className="button primary full lg" onClick={() => navigate("/buy/review")}>Review and buy {ready.length} jar{ready.length > 1 ? "s" : ""} <ArrowRight size={18} /></button>
    </div>}

    <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet ? `${assetName(sheet.assetId, sheet.name)} jar` : ""}>
      {sheet && <>
        <div className="sheet-jar"><GlassJar pct={pct(bi(sheet.amountUsd6), bi(sheet.readyMinUsd6))} ready={sheet.state === "ready"} size={64} icon={sheet.icon} name={assetName(sheet.assetId, sheet.name)} tone={toneFor(sheet.assetId)} /><div><strong className="num big">{fmtUsd6(sheet.amountUsd6)}</strong><p className="sub">{sheet.state === "ready" ? "Ready · tap to buy" : "Filling · fills from your next purchases"}</p></div></div>
        <button className="button primary full" onClick={() => { setSheet(null); navigate(reviewOne(sheet)); }}>{sheet.state === "ready" ? "Review and buy" : "Buy now anyway"}</button>
      </>}
    </Sheet>
  </div>;
}

const MIN_BUY_USD6 = 100_000n;
const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : (e as { code?: string })?.code);
const detailsOf = (e: unknown) => (e instanceof ApiError ? (e.details as Record<string, string> | undefined) : undefined);

/** The Arc steps of a buy: what each one does before approval, then a live status per call with explorer links. */
export function ArcPlan({ labels, steps }: { labels: string[]; steps: StepUpdate[] }) {
  return <ol className="card list track arc-plan" aria-live="polite">
    {labels.map((label, i) => {
      const s = steps.find(x => x.index === i);
      const state = s?.state === "done" ? "done" : s ? "active" : "todo";
      return <li className={`row ${state}`} key={i}>
        <StepIcon state={state} n={i + 1} />
        <span className="row-main"><span className="row-title">{label}</span>
          <span className="row-sub wrap">{!s ? arcStepWhy(label) : s.state === "signing" ? "Signing…" : s.state === "confirming" ? "Confirming on Arc…" : "Confirmed"}</span></span>
        {s?.txHash && <a className="fineprint" href={`https://explorer.arc.io/tx/${s.txHash}`} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Arc</a>}
      </li>;
    })}
  </ol>;
}

export function BuyReview({ all = false, assetId, amountUsd6 }: { all?: boolean; assetId?: string; amountUsd6?: string }) {
  const { navigate } = useApp();
  // A typed amount is a buy request; we only *suggest* the jar amount (your rules).
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<"idle" | "starting" | "review" | "arc" | "submitting">("idle");
  // Arc steps waiting for one approval on our own sheet (no wallet popup per step).
  const [arcPlan, setArcPlan] = useState<{ batchId: string; action: Extract<SignableAction, { kind: "evm_calls" }> } | null>(null);
  const [steps, setSteps] = useState<StepUpdate[]>([]);
  const [err, setErr] = useState<string | null>(null);
  // D46: the token each company jar buys, when the buyer picks another than the recommended one.
  const [picks, setPicks] = useState<Record<string, string>>({});
  // D47: the exchange each row is held to (absent = best price over every exchange), and the open Compare sheet.
  const [exch, setExch] = useState<Record<string, ExchangePick>>({});
  const [compare, setCompare] = useState<{ jarId: string; assetId: string; amount: string; token: string } | null>(null);
  // Jar tap passes the jar balance; holdings "Buy more" falls back to $1.
  const seedAmt = amountUsd6 && bi(amountUsd6) >= MIN_BUY_USD6 ? amountUsd6 : "1000000";
  const seeded = assetId && !amounts[assetId] ? { [assetId]: seedAmt } : {};
  const req = { ...seeded, ...amounts };
  const r = useApi(`review:${all}:${JSON.stringify(req)}`, () => api.buysReview(all, Object.keys(req).length ? req : undefined));
  const [left, setLeft] = useState(30);
  useEffect(() => {
    if (!r.data || phase !== "idle") return;
    const end = new Date(r.data.expiresAt).getTime();
    const t = setInterval(() => { const sLeft = Math.max(0, Math.round((end - Date.now()) / 1000)); setLeft(sLeft); if (sLeft === 0) r.reload(); }, 1000);
    return () => clearInterval(t);
  }, [r.data, r, phase]);
  useEffect(() => {
    const data = r.data; if (!data) return;
    setInputs(prev => { const next = { ...prev }; for (const row of data.rows) if (next[row.assetId] == null) next[row.assetId] = usd6ToDollarsInput(row.amountUsd6); return next; });
  }, [r.data]);
  const d = r.data;
  const rows = d?.rows ?? [];
  /** The token a row will buy: the buyer's pick if it's still buyable, else the server's default. */
  const chosen = (q: BuyRow): BuyRow | BuyOption => {
    const pick = q.options?.find(o => o.assetId === picks[q.assetId] && o.selectable);
    return pick ?? q;
  };
  const selectable = rows.filter(x => chosen(x).selectable);
  // Totals follow the chosen tokens (the amounts don't change, only the fees).
  const feeTotal = selectable.reduce((s, q) => s + bi(chosen(q).fees.totalUsd6), 0n);
  const feePct = bi(d?.totalUsd6) > 0n ? Number((feeTotal * 10_000n) / bi(d?.totalUsd6)) : 0;
  const tokenPicks = Object.fromEntries(rows.flatMap(q => { const c = chosen(q); return c !== q && "recommended" in c && c.assetId !== q.tokenAssetId ? [[q.assetId, c.assetId]] : []; }));
  const exchangePicks = Object.fromEntries(Object.entries(exch).filter(([, p]) => p.key !== "best").map(([k, p]) => [k, p.key]));
  const dirty = rows.some(q => { const v = dollarsToUsd6(inputs[q.assetId] ?? ""); return v !== null && v !== q.amountUsd6; });
  const applyAmounts = () => {
    const next: Record<string, string> = {};
    for (const q of rows) {
      const v = dollarsToUsd6(inputs[q.assetId] ?? "");
      if (!v) { setErr("Enter a dollar amount like 0.50"); return; }
      if (BigInt(v) < MIN_BUY_USD6) { setErr("The smallest buy is $0.10"); return; }
      next[q.assetId] = v;
    }
    setErr(null); setAmounts(next);
  };
  const fail = (e: unknown) => {
    const code = codeOf(e);
    const details = detailsOf(e);
    setErr(code === "INSUFFICIENT_FREE" && details?.availableUsd6
      ? `You have ${fmtUsd6(details.availableUsd6)} available${details.where === "solana" ? " on Solana" : " on Arc"}. Add funds or buy a smaller amount.`
      : errorCopy(code ?? "CHALLENGE_FAILED"));
    setPhase("idle"); setArcPlan(null);
    // A half-done Arc run is rebuilt from chain state on the next start (vault `free` is reused), never re-sent as-is.
    if (code === "QUOTE_EXPIRED" || code === "TX_REVERTED" || code === "TX_NOT_FOUND") r.reload();
    // D46: a picked token that's no longer offered: back to the recommended ones on fresh quotes.
    if (code === "VALIDATION" && details?.reason === "token_not_offered") { setPicks({}); r.reload(); }
    // D47: an exchange that no longer qualifies: back to the best route.
    if (code === "VALIDATION" && details?.reason === "exchange_not_offered") { setExch({}); r.reload(); }
  };
  // Navigate first — refreshAll() remounts siblings and was racing the buy screen into the Next error page.
  const go = (batchId: string) => { navigate(`/buy/${batchId}`); refreshAll(); };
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
  const buy = async () => {
    if (!d) return;
    setErr(null); setSteps([]); setPhase("starting");
    try {
      const start = await api.buy(d.quoteId, tokenPicks, exchangePicks);
      if (start.action?.kind === "evm_calls" && !isNoopAction(start.action)) {
        setArcPlan({ batchId: start.batchId, action: start.action }); setPhase("review");
        return;
      }
      if (start.action) {
        setPhase("arc");
        const signed = await signAction(start.action);
        setPhase("submitting");
        await api.buyArcSubmitted(start.batchId, signed.txHash!);
      }
      go(start.batchId);
    } catch (e) { fail(e); }
  };
  const busy = phase !== "idle";
  const phaseLabel = phase === "starting" ? "Preparing…" : phase === "review" ? "Waiting for your approval…" : phase === "arc" ? "Signing on Arc…" : phase === "submitting" ? "Checking Arc receipt…" : null;
  const arcLabels = arcPlan ? arcPlan.action.calls.map((_, i) => arcPlan.action.labels?.[i] ?? `Step ${i + 1}`) : [];
  const arcDone = steps.filter(x => x.state === "done").length;
  return <div className="page flow wide">
    <FlowHead title={rows.length ? `Buy ${selectable.length || rows.length} asset${rows.length > 1 ? "s" : ""}` : "Buy"} back="/jars" />
    <ErrorState error={r.error} onRetry={r.reload} />
    {d && !busy && <div className="live"><Ring value={(left / 30) * 100} size={30} stroke={3} /><span>Live Jupiter quotes · refresh in <b className="num">{left} s</b></span></div>}
    {r.loading && !d && <SkeletonList rows={3} />}
    {d && <div className="two-col">
      <div className="quotes">
        {rows.map(row => { const q = chosen(row); const name = assetName(row.assetId, row.name); return <article className={`card quote ${q.selectable ? "" : "off"}`} key={row.assetId}>
          <header className="quote-top">
            <Monogram name={name} icon={q.icon ?? row.icon} tone={toneFor(row.assetId)} />
            <div className="row-main"><div className="row-title">{name} <PriceTag token={q.token} usd6={q.refPriceUsd6} /></div><div className="row-sub">{q.selectable ? <RouteTags issuer={q.issuer} venue={q.venue} chain={q.chain} /> : q.reason === "fees_high" ? `Fees too high (${(q.fees.pctBps / 100).toFixed(2)}%)` : "Not on-chain yet"}</div></div>
            <strong className="num">{fmtUsd6(row.amountUsd6)}</strong>
          </header>
          {(row.options?.length ?? 0) > 1 && <TokenOptions row={row} value={q.assetId} disabled={busy} onPick={id => { haptic(5); setPicks(p => ({ ...p, [row.assetId]: id })); setExch(x => { const n = { ...x }; delete n[row.assetId]; return n; }); }} />}
          {q.selectable && q.mint && <ExchangeLine pick={exch[row.assetId] ?? BEST} route={q.route} unit={q.token} disabled={busy} prefetch={{ assetId: q.assetId, side: "buy", amount: row.amountUsd6 }}
            onOpen={() => setCompare({ jarId: row.assetId, assetId: q.assetId, amount: row.amountUsd6, token: q.token ?? "" })} />}
          {q.thin && <p className="fineprint"><AlertTriangle size={14} /> Thin market: under $10k of liquidity across all exchanges.</p>}
          {q.mint && <p className="fineprint mono">{q.issuer ?? "Token"} · mint {q.mint.slice(0, 4)}…{q.mint.slice(-4)} · {q.decimals} decimals</p>}
          {q.arkiv && <a className="fineprint" href={q.arkiv.url} target="_blank" rel="noreferrer"><ShieldCheck size={14} /> Token verified on Arkiv</a>}
          {bi(q.price?.usd6PerUnit) > 0n && <dl className="quote-grid">
            <div><dt>Your price</dt><dd>{fmtUsd6(q.price.usd6PerUnit)}{q.token ? ` / ${q.token}` : ""}</dd></div>
            <div><dt>You get</dt><dd>{q.estQty} {q.token}</dd></div>
            <div><dt>At least</dt><dd>{q.minQty ?? q.estQty} {q.token}</dd></div>
            <div><dt>Route cost</dt><dd>{fmtUsd6(q.fees.totalUsd6)} ({((q.fees?.pctBps ?? 0) / 100).toFixed(2)}%)</dd></div>
          </dl>}
          {(q.mint || q.selectable) && <div className="quote-amount field">
            <label htmlFor={`amt-${row.assetId}`}>Amount (USD)</label>
            <div className="btn-row">
              <input id={`amt-${row.assetId}`} inputMode="decimal" disabled={busy} value={inputs[row.assetId] ?? ""} onChange={e => setInputs(i => ({ ...i, [row.assetId]: e.target.value }))} aria-label={`Amount for ${name}`} />
              {bi(row.suggestedUsd6) > 0n && <button type="button" className="chip" disabled={busy} onClick={() => setInputs(i => ({ ...i, [row.assetId]: usd6ToDollarsInput(row.suggestedUsd6) }))}>Suggested {fmtUsd6(row.suggestedUsd6)}</button>}
            </div>
          </div>}
        </article>; })}
        {rows.some(q => (q.options?.length ?? 0) > 1) && <TagLegend />}
        {dirty && !busy && <button className="button secondary full" onClick={applyAmounts}>Update quotes</button>}
      </div>
      <div>
        <section className="card summary">
          <div className="summary-line"><span>Total</span><strong>{fmtUsd6(d.totalUsd6)}</strong></div>
          <div className="summary-line"><span>Route costs</span><strong>{fmtUsd6(feeTotal.toString())} ({(feePct / 100).toFixed(2)}%)</strong></div>
          {bi(d.funding?.solanaUsdc6) > 0n && <div className="summary-line"><span>From your Solana USDC</span><strong>{fmtUsd6((bi(d.totalUsd6) - bi(d.funding?.bridgeUsd6)).toString())}</strong></div>}
          {bi(d.funding?.bridgeUsd6) > 0n && <div className="summary-line"><span>Moved from Arc (CCTP)</span><strong>{fmtUsd6(d.funding.bridgeUsd6)}</strong></div>}
          <p className="sub">Arc balance {fmtUsd6(d.funding.arcUsdc6)} · Solana USDC {fmtUsd6(d.funding.solanaUsdc6)}. Price protection 1%.</p>
        </section>
        {d.destination && <p className="fineprint">Shares go straight to your Solana wallet <span className="mono">{d.destination.slice(0, 4)}…{d.destination.slice(-4)}</span>. You pick how to pay the Solana gas when you sign.</p>}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="dock">
          {phaseLabel ? <button className="button primary full lg" disabled><Spinner /> {phaseLabel}</button>
            : dirty ? <button className="button primary full lg" onClick={applyAmounts}>Update quotes first</button>
            : selectable.length ? <ConfirmAction label={`Buy now · ${fmtUsd6(d.totalUsd6)}`} onConfirm={buy} />
            : <button className="button primary full lg" disabled>Nothing can be bought right now</button>}
          <p className="fineprint center"><ShieldCheck size={14} /> You sign every step. Nothing moves without you.</p>
        </div>
      </div>
    </div>}
    {compare && <CompareExchanges open onClose={() => setCompare(null)} assetId={compare.assetId} side="buy" amount={compare.amount} token={compare.token}
      value={(exch[compare.jarId] ?? BEST).key} onPick={p => { haptic(5); setExch(x => ({ ...x, [compare.jarId]: p })); }} />}
    <Sheet open={!!arcPlan} onClose={() => { if (phase === "review") { setArcPlan(null); setPhase("idle"); } }} title={`Approve ${arcLabels.length} step${arcLabels.length > 1 ? "s" : ""} on Arc`}>
      <RouteStrip running={phase !== "review"} done={arcDone === arcLabels.length && arcLabels.length > 0} />
      <p className="sub">Moves {fmtUsd6(d?.funding.bridgeUsd6)} of your Arc USDC to your own Solana wallet, where each share is bought. You approve once here; your wallet then signs each step in order.</p>
      <ArcPlan labels={arcLabels} steps={steps} />
      {phase === "review"
        ? <div className="dock">
            <button className="button primary full lg" onClick={() => { haptic(10); void runArc(); }}>Approve and start <ArrowRight size={18} /></button>
            <button className="button quiet full" onClick={() => { setArcPlan(null); setPhase("idle"); }}>Cancel</button>
          </div>
        : <div className="dock"><button className="button primary full lg" disabled><Spinner /> {phase === "submitting" ? "Checking Arc receipt…" : `Step ${Math.min(arcDone + 1, arcLabels.length)} of ${arcLabels.length}…`}</button></div>}
      <p className="fineprint center"><ShieldCheck size={14} /> Only these steps, only this amount. Checked on your device before signing.</p>
    </Sheet>
  </div>;
}

/**
 * D46: the tokens a company jar can buy (AAPLx, AAPLon…), each quoted exactly at this amount. The cheapest
 * buyable one is pre-selected and tagged Recommended; the buyer can pick any other buyable one.
 */
function TokenOptions({ row, value, disabled, onPick }: { row: BuyRow; value: string; disabled: boolean; onPick: (assetId: string) => void }) {
  return <div className="tok-opts" role="radiogroup" aria-label={`Which ${row.name} token to buy`}>
    {row.options!.map(o => { const on = o.assetId === value; return <button key={o.assetId} type="button" role="radio" aria-checked={on} className={`tok-opt${on ? " on" : ""}`} disabled={disabled || !o.selectable} onClick={() => { if (!on) onPick(o.assetId); }}>
      <span className="tok-opt-top">
        {on && <Check size={16} aria-hidden="true" />}
        <Monogram name={o.token ?? o.assetId} icon={o.icon} tone={toneFor(o.assetId)} size={24} />
        <b>{o.token ?? o.assetId}</b>
        <RouteTags issuer={o.issuer} venue={o.venue} chain={o.chain} />
        {o.recommended && <span className="tok-rec">Recommended</span>}
        {o.selectable && <span className="num">{o.estQty} {o.token}</span>}
      </span>
      <span className="tok-opt-stats">
        {o.selectable ? <span>Cost {fmtUsd6(o.fees.totalUsd6)} ({fmtBps(o.fees.pctBps)})</span> : <span>{o.reason === "fees_high" ? `Fees too high (${fmtBps(o.fees.pctBps)})` : "No route right now"}</span>}
        {bi(o.price?.usd6PerUnit) > 0n && <span>{fmtUsd6(o.price.usd6PerUnit)} each</span>}
        {o.liquidityUsd6 && <span>Liquidity {fmtCompact(o.liquidityUsd6)}</span>}
        {o.volume24hUsd6 && <span>24h vol {fmtCompact(o.volume24hUsd6)}</span>}
        {o.mcapUsd6 && <span>Market cap {fmtCompact(o.mcapUsd6)}</span>}
        {o.gapBps != null && <span>{o.gapBps > 0 ? "+" : o.gapBps < 0 ? "−" : ""}{fmtBps(o.gapBps)} vs the share</span>}
      </span>
    </button>; })}
  </div>;
}

const STAGES: { key: string; label: string; doneAfter: BuyProgress["status"][] }[] = [
  { key: "arc", label: "USDC leaves your Arc vault", doneAfter: ["attesting", "minting", "swap_ready", "swapping", "done", "done_partial"] },
  { key: "attest", label: "Circle attests the transfer (CCTP)", doneAfter: ["minting", "swap_ready", "swapping", "done", "done_partial"] },
  { key: "mint", label: "USDC arrives in your Solana wallet", doneAfter: ["swap_ready", "swapping", "done", "done_partial"] },
];

function elapsed(from: string) { const s = Math.max(0, Math.round((Date.now() - new Date(from).getTime()) / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; }

/** D50: three ways to pay Solana gas, each with its exact costs; unavailable ones say why and how to turn them on. */
export function FeePicker({ views, loading, error, onReload, value, suggested, disabled, onPick }: {
  views: FeeModeView[] | null; loading: boolean; error: boolean; onReload: () => void;
  value: FeeMode | "legacy" | null; suggested: FeeMode | null; disabled: boolean; onPick: (m: FeeMode | "legacy") => void;
}) {
  const { notify } = useApp();
  const copy = async (a: string) => { try { await navigator.clipboard.writeText(a); haptic(8); notify("Address copied"); } catch { notify("Couldn't copy"); } };
  return <section className="card" style={{ marginTop: 20, padding: 14 }} aria-label="How to pay Solana gas">
    <p className="kicker" style={{ margin: 0 }}>Pay the Solana gas with</p>
    {!views && loading && <Skeleton h={120} mt={10} />}
    {!views && error && <p className="sub">Couldn&apos;t load the gas options. <button className="button quiet sm" onClick={onReload}>Try again</button>
      {value === "legacy" ? <strong> Ownback&apos;s gas wallet pays.</strong> : <button className="button quiet sm" disabled={disabled} onClick={() => onPick("legacy")}>Let Ownback pay the gas</button>}</p>}
    {views && <div className="tok-opts" role="radiogroup" aria-label="Who pays the Solana gas">
      {views.map(v => {
        const on = value === v.mode;
        return <div key={v.mode}>
          <button type="button" role="radio" aria-checked={on} className={`tok-opt${on ? " on" : ""}`} disabled={disabled || !v.available} onClick={() => onPick(v.mode)} style={{ width: "100%" }}>
            <span className="tok-opt-top">
              {on && <Check size={16} aria-hidden="true" />}
              <b>{v.title}</b>
              {!on && v.available && suggested === v.mode && <span className="tok-rec">Last used</span>}
            </span>
            <span className="tok-opt-stats"><span>{v.available ? v.sub : v.off}</span></span>
          </button>
          {(on || !v.available) && <dl className="summary" style={{ margin: "6px 4px 2px", fontSize: 12.5 }}>
            {v.lines.map(([k, val]) => <div className="summary-line" key={k}><span>{k}</span><strong style={{ textAlign: "right" }}>{val}</strong></div>)}
          </dl>}
          {v.fund && <div style={{ margin: "6px 4px 2px" }}>
            <p className="fineprint" style={{ margin: "0 0 6px" }}>{v.fund.label}</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <a className="button secondary sm" href={`solana:${v.fund.address}`}><Send size={14} /> Send SOL</a>
              <button className="button quiet sm mono" onClick={() => copy(v.fund!.address)} aria-label={`Copy address ${v.fund.address}`}><Copy size={14} /> {v.fund.address.slice(0, 4)}…{v.fund.address.slice(-4)}</button>
              <button className="button quiet sm" onClick={onReload} disabled={loading}><RefreshCw size={14} /> Check again</button>
            </div>
          </div>}
        </div>;
      })}
    </div>}
    {views && <p className="fineprint" style={{ marginBottom: 0 }}>Picking an option doesn&apos;t sign anything.</p>}
  </section>;
}

export function BuyDone({ batchId }: { batchId: string }) {
  const { navigate } = useApp();
  const [signing, setSigning] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [, tick] = useState(0);
  const b = useApi(`buy:${batchId}`, () => api.buyProgress(batchId), { pollMs: 2500 });
  const d = b.data;
  const finished = d && (d.status === "done" || d.status === "failed");
  useEffect(() => { if (finished) { refreshAll(); haptic([12, 60, 12, 60, 24]); } }, [finished]);
  useEffect(() => { if (finished) return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [finished]);

  // D50: the buyer picks who pays Solana gas before any swap is signed. The last pick is preselected, never auto-used.
  // "legacy": options couldn't load (e.g. an older server); the relay pays as before D50.
  const [feeMode, setFeeMode] = useState<FeeMode | "legacy" | null>(() => gasForBatch.get(batchId) ?? null);
  // Picking only selects; signing starts from the main button, or right away when the pick came with the Buy tap.
  const [armed, setArmed] = useState(() => gasForBatch.has(batchId));
  const [lastMode, setLastMode] = useState<FeeMode | null>(null);
  useEffect(() => { try { const m = localStorage.getItem(FEE_MODE_KEY); if (m === "usdc" || m === "sol" || m === "gasless") setLastMode(m); } catch { /* memory only */ } }, []);
  const swappable = !!d && (d.status === "swap_ready" || d.status === "swapping" || d.status === "failed" || d.status === "done_partial") && d.entries.some(e => e.status !== "bought");
  const fo = useApi(swappable ? `fee:${batchId}` : null, () => api.buyFeeOptions(batchId));
  const pickMode = (m: FeeMode | "legacy") => { setFeeMode(m); setArmed(false); auto.current = false; if (m === "legacy") return; setLastMode(m); try { localStorage.setItem(FEE_MODE_KEY, m); } catch { /* memory only */ } };

  // D47: the exchange this token was held to can't fill it any more; the buyer decides, never a silent switch.
  const [routeChanged, setRouteChanged] = useState<BuyEntry | null>(null);
  const swapOne = useCallback(async (e: BuyEntry, best = false) => {
    if (!feeMode) { setErr("Pick how to pay the Solana gas first."); return; }
    setSigning(e.assetId); setErr(null);
    try {
      const { action } = await api.buySwap(batchId, e.assetId, best, feeMode === "legacy" ? undefined : feeMode);
      const signed = await signAction(action);
      if (!signed.signedTx) throw Object.assign(new Error("CHALLENGE_FAILED"), { code: "CHALLENGE_FAILED" });
      await api.buySwapSubmit(batchId, e.assetId, signed.signedTx);
    } catch (x) {
      if (codeOf(x) === "ROUTE_CHANGED") { setRouteChanged(e); return; }
      const details = detailsOf(x);
      const feeMsg = feeErrorCopy(codeOf(x), details as Record<string, unknown> | undefined);
      const msg = feeMsg ? feeMsg : codeOf(x) === "INSUFFICIENT_FREE" && details?.availableUsd6
        ? `You have ${fmtUsd6(details.availableUsd6)} on Solana. Add funds or buy a smaller amount.`
        : errorCopy(codeOf(x));
      setErr(`${assetName(e.assetId, e.name)}: ${msg}`);
    } finally { setSigning(null); b.reload(); fo.reload(); }
  }, [batchId, b, fo, feeMode]);

  // Auto-sign only fresh quoted rows — paused ones wait for an explicit Retry so we don't loop failures.
  const auto = useRef(false);
  useEffect(() => {
    if (!d || !feeMode || !armed || auto.current || signing || retrying || (d.status !== "swap_ready" && d.status !== "swapping")) return;
    const pending = d.entries.filter(e => e.status === "quoted" && !e.error);
    if (!pending.length) return;
    auto.current = true;
    (async () => { for (const e of pending) await swapOne(e); })();
  }, [d, feeMode, armed, signing, retrying, swapOne]);

  const retryPipeline = async () => {
    setRetrying(true); setErr(null); auto.current = false;
    try {
      await api.buyRetry(batchId);
      await b.reload();
    } catch (x) {
      if (codeOf(x) === "VALIDATION" && detailsOf(x)?.reason === "needs_new_buy") {
        setErr("This buy never left Arc. Start a new buy from Review.");
      } else {
        setErr(errorCopy(codeOf(x)));
      }
    } finally { setRetrying(false); }
  };

  const views = fo.data && d ? feeModeViews(fo.data, Object.fromEntries(d.entries.map(e => [e.assetId, e.amountUsd6]))) : null;
  const quotedLeft = d?.entries.filter(e => e.status === "quoted" && !e.error).length ?? 0;
  const bought = d?.entries.filter(e => e.status === "bought") ?? [];
  const open = d?.entries.filter(e => e.status !== "bought") ?? [];
  const canSwap = d && (d.status === "swap_ready" || d.status === "swapping" || d.status === "failed" || d.status === "done_partial");
  const stages = d && bi(d.bridgeUsd6) > 0n ? STAGES : [];
  const cctpStuck = d && (d.status === "attesting" || d.status === "minting" || (d.status === "bridging" && !!d.links.arc));
  const needsNewBuy = d?.status === "bridging" && !d.links.arc;
  const showRetry = !!(d && (d.error || cctpStuck || open.some(e => e.status === "paused" || e.status === "waiting") || d.status === "failed" || d.status === "done_partial"));
  const batchErr = pipelineCopy(d?.error);
  const kicker = !d ? "Loading…"
    : d.status === "done" ? "In your wallet"
    : d.status === "failed" ? "Paused — tap Retry to continue"
    : d.status === "bridging" ? "Waiting for your Arc approval"
    : d.status === "attesting" ? "Circle is attesting the transfer · usually under a minute"
    : d.status === "minting" ? "Delivering USDC on Solana"
    : "Sign each swap to finish";

  const market = d?.trigger === "market" ? d.entries[0] : undefined; // D35: a Markets buy is one asset, no jars
  const marketBack = market ? `/markets/${encodeURIComponent(market.assetId)}` : null;
  return <div className="page flow narrow">
    <FlowHead title={d?.status === "done" ? (market ? "Bought" : "Buy done") : market ? `Buying ${market.token ?? assetName(market.assetId, market.name)}` : "Buying"} back={marketBack ?? "/"} />
    <ErrorState error={b.error} onRetry={b.reload} />
    <div className="center celebrate">
      <div className="burst" aria-hidden="true">{d?.status === "done" && Array.from({ length: 10 }, (_, i) => <i key={i} style={{ "--a": `${i * 36}deg` } as React.CSSProperties} />)}<Coin3D size={112} /></div>
      <p className="kicker">{kicker}</p>
      {market?.status === "bought" ? <h1 className="h-hero">Bought<br />{market.qty} {market.token}</h1>
        : <h1 className="h-hero">{bought.length} of {d?.entries.length ?? "…"}<br />bought</h1>}
      {d && <p className="sub">{fmtUsd6(d.boughtUsd6)} of {fmtUsd6(d.totalUsd6)} · {elapsed(d.startedAt)}</p>}
    </div>
    {batchErr && <p className="error" role="alert"><AlertTriangle size={14} /> {d?.status === "attesting" || d?.status === "minting" ? "Still working: " : ""}{batchErr}</p>}
    {err && <p className="error" role="alert">{err}</p>}
    {swappable && <FeePicker views={views} loading={fo.loading} error={!!fo.error} onReload={fo.reload} value={feeMode} suggested={lastMode} disabled={!!signing} onPick={pickMode} />}
    {swappable && feeMode && !armed && quotedLeft > 0 && <button className="button primary full lg" style={{ marginTop: 12 }} disabled={!!signing || retrying} onClick={() => { haptic(10); setArmed(true); }}>
      Sign and buy · {feeMode === "legacy" ? "Ownback pays gas" : views?.find(v => v.mode === feeMode)?.title ?? "gas picked"} <ArrowRight size={18} />
    </button>}
    {d && <ol className="card list track" style={{ marginTop: 20 }} aria-live="polite">
      {stages.map(st => {
        const done = st.doneAfter.includes(d.status);
        const active = !done && ((st.key === "arc" && d.status === "bridging") || (st.key === "attest" && d.status === "attesting") || (st.key === "mint" && d.status === "minting"));
        const link = st.key === "arc" ? d.links.arc : st.key === "mint" ? d.links.mint : undefined;
        return <li className={`row ${done ? "done" : active ? "active" : "todo"}`} key={st.key}>
          <StepIcon state={done ? "done" : active ? "active" : "todo"} />
          <span className="row-main">
            <span className="row-title">{st.label}</span>
            <span className="row-sub">{st.key === "arc" ? fmtUsd6(d.bridgeUsd6) : active && d.error ? pipelineCopy(d.error) : active ? "In progress" : done ? "Done" : "Waiting"}</span>
          </span>
          {link && <a className="fineprint" href={link} target="_blank" rel="noreferrer"><ExternalLink size={14} /> {st.key === "arc" ? "Arc" : "Solscan"}</a>}
        </li>;
      })}
      {d.entries.map(e => {
        const name = assetName(e.assetId, e.name);
        const busy = signing === e.assetId || e.status === "sent";
        const entryErr = pipelineCopy(e.error);
        const on = e.exchange ? ` · on ${e.exchange}` : "";
        const sub = e.status === "bought" ? `${e.qty} ${e.token ?? ""} at ${fmtUsd6(e.fillPriceUsd6 ?? "0")}${on}`
          : busy ? "Approve in wallet, then confirming on Solana…"
          : e.status === "paused" ? (entryErr || "Didn't go through")
          : canSwap ? (feeMode ? `Ready to sign${on}` : "Pick how to pay gas above")
          : "Waits for USDC on Solana";
        return <li className="row" key={e.assetId}>
          <Monogram name={name} icon={e.icon} tone={toneFor(e.assetId)} size={34}>{e.status === "bought" ? <Check size={18} strokeWidth={2.6} /> : busy ? <Spinner /> : e.icon ? undefined : name.slice(0, 2).toUpperCase()}</Monogram>
          <span className="row-main">
            <span className="row-title">Buy {e.token ?? name}</span>
            <span className="row-sub">{sub}</span>
          </span>
          <span className="row-end">
            <span className="row-value">{fmtUsd6(e.spentUsd6 ?? e.amountUsd6)}</span>
            {e.explorerUrl && <a className="fineprint" href={e.explorerUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Solscan</a>}
            {canSwap && !busy && e.status !== "bought" && (
              <button className="button secondary sm" disabled={!!signing || retrying || !feeMode} title={feeMode ? undefined : "Pick how to pay gas first"} onClick={() => (e.error?.startsWith("ROUTE_CHANGED") ? setRouteChanged(e) : swapOne(e))}>
                {e.status === "quoted" && !e.error ? "Sign and buy" : "Retry"}
              </button>
            )}
          </span>
        </li>;
      })}
    </ol>}
    <Sheet open={!!routeChanged} onClose={() => setRouteChanged(null)} title="Route changed">
      <p className="sub">{routeChanged?.exchange ?? "The exchange you picked"} can't fill your {routeChanged?.token ?? "buy"} at a fair price any more. Nothing was bought, and your USDC is still in your Solana wallet.</p>
      <div className="dock">
        <button className="button primary full lg" onClick={() => { const e = routeChanged!; setRouteChanged(null); void swapOne(e, true); }}>Buy at the best price <ArrowRight size={18} /></button>
        <button className="button quiet full" onClick={() => setRouteChanged(null)}>Not now</button>
      </div>
      <p className="fineprint center">The best price can use any exchange. You still sign the swap.</p>
    </Sheet>
    {!d && !b.error && <Skeleton h={180} mt={28} />}
    {d && d.status !== "done" && <p className="fineprint center">You can leave this screen; the transfer keeps going. Come back from Activity to sign the swaps.</p>}
    {market && (d?.status === "failed" || market.status === "paused") && bi(d?.bridgeUsd6) > 0n && <p className="callout">Your {fmtUsd6(d!.bridgeUsd6)} is safe as USDC in your Solana wallet. Retry the swap, or keep it for your next trade.</p>}
    <div className="dock">
      {needsNewBuy && <button className="button primary full lg" onClick={() => navigate(marketBack ? `${marketBack}?trade=buy` : "/buy/review")}>Start a new buy <ArrowRight size={18} /></button>}
      {showRetry && !needsNewBuy && (
        <button className="button primary full lg" disabled={retrying || !!signing} onClick={retryPipeline}>
          {retrying ? <><Spinner /> Retrying…</> : <><RefreshCw size={16} /> Retry</>}
        </button>
      )}
      <button className={`button ${showRetry || needsNewBuy ? "quiet" : "primary"} full lg`} onClick={() => navigate(market ? `/holdings/${encodeURIComponent(market.assetId)}` : "/holdings")}>
        {market ? "View in Holdings" : "See what you own"} {!(showRetry || needsNewBuy) && <ArrowRight size={18} />}
      </button>
      {marketBack && <button className="button secondary full" onClick={() => navigate(marketBack)}>Back to {assetName(market!.assetId, market!.name)}</button>}
      {bought[0] && <button className="button quiet full" onClick={() => navigate(`/holdings/${encodeURIComponent(bought[0].assetId)}#share`)}><Share2 size={16} /> Share what I own</button>}
    </div>
  </div>;
}

export function SellReview({ assetId }: { assetId: string }) {
  const { navigate } = useApp();
  const [qty, setQty] = useState("");
  const [qtyApplied, setQtyApplied] = useState<string | undefined>();
  const r = useApi(`sell:${assetId}:${qtyApplied ?? "all"}`, () => api.sellsReview(assetId, qtyApplied));
  const [phase, setPhase] = useState<"idle" | "building" | "signing" | "submitting">("idle");
  const [err, setErr] = useState<string | null>(null);
  // D47: where to sell (best price over every exchange by default), and the Compare / Route changed sheets.
  const [ex, setEx] = useState<ExchangePick>(BEST);
  const [comparing, setComparing] = useState(false);
  const [routeChanged, setRouteChanged] = useState(false);
  useEffect(() => { if (r.data && !qty) setQty(r.data.qty); }, [r.data, qty]);
  const d = r.data;
  const dirty = !!d && qty.trim() !== "" && qty.trim() !== d.qty;
  const sell = async (pick = ex) => {
    if (!d) return;
    setErr(null); setPhase("building");
    try {
      const start = await api.sell(assetId, d.qty, "holding", pick.key);
      if (start.action) {
        setPhase("signing");
        const signed = await signAction(start.action);
        setPhase("submitting");
        await api.sellSubmit(start.sellId, signed.signedTx!);
      }
      refreshAll(); navigate(`/sell/${start.sellId}`);
    } catch (e) {
      setPhase("idle");
      if (codeOf(e) === "ROUTE_CHANGED") { setRouteChanged(true); return; }
      if (codeOf(e) === "VALIDATION" && detailsOf(e)?.reason === "exchange_not_offered") setEx(BEST);
      setErr(errorCopy(codeOf(e))); r.reload();
    }
  };
  const label = phase === "building" ? "Getting the best route…" : phase === "signing" ? "Approve in wallet…" : phase === "submitting" ? "Confirming on Solana…" : null;
  return <div className="page flow narrow">
    <FlowHead title="Sell" back={`/holdings/${encodeURIComponent(assetId)}`} />
    <ErrorState error={r.error} onRetry={r.reload} />
    {r.loading && !d && <SkeletonList rows={3} />}
    {d && <>
      <section className="card summary">
        <div className="summary-line"><span>You hold</span><strong>{d.heldQty} {d.token}</strong></div>
        <div className="summary-line"><span>Selling</span><strong>{d.qty} {d.token}</strong></div>
        <div className="summary-line"><span>You get about</span><strong>{fmtUsd6(d.estUsdcUsd6)} USDC</strong></div>
        <div className="summary-line"><span>Route cost</span><strong>{fmtUsd6(d.fees.totalUsd6)} ({(d.fees.pctBps / 100).toFixed(2)}%)</strong></div>
        <p className="fineprint mono">mint {d.mint.slice(0, 4)}…{d.mint.slice(-4)} · {d.decimals} decimals · market {fmtUsd6(d.priceUsd6)}</p>
        <ExchangeLine pick={ex} unit="USDC" disabled={phase !== "idle" || dirty} prefetch={{ assetId, side: "sell", amount: d.amountRaw, eager: true }} onOpen={() => setComparing(true)} />
      </section>
      <CompareExchanges open={comparing} onClose={() => setComparing(false)} assetId={assetId} side="sell" amount={d.amountRaw} token={d.token} value={ex.key} onPick={p => { haptic(5); setEx(p.key === "best" ? BEST : { ...p, out: p.out ? fmtUsd6(p.out).replace(/^\$/, "") : undefined }); }} />
      <Sheet open={routeChanged} onClose={() => setRouteChanged(false)} title="Route changed">
        <p className="sub">{ex.label} can't fill this sell at a fair price any more. Nothing was sold.</p>
        <div className="dock">
          <button className="button primary full lg" onClick={() => { setRouteChanged(false); setEx(BEST); void sell(BEST); }}>Sell at the best price <ArrowRight size={18} /></button>
          <button className="button quiet full" onClick={() => setRouteChanged(false)}>Not now</button>
        </div>
      </Sheet>
      <label className="field" htmlFor="sell-qty">Quantity to sell
        <div className="btn-row">
          <input id="sell-qty" inputMode="decimal" value={qty} disabled={phase !== "idle"} onChange={e => setQty(e.target.value)} />
          <button type="button" className="chip" disabled={phase !== "idle"} onClick={() => { setQty(d.heldQty); setQtyApplied(d.heldQty); }}>Max</button>
        </div>
      </label>
      <p className="fineprint">USDC lands in your Solana wallet. You can move it to Arc from Holdings.</p>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="dock">
        {label ? <button className="button primary full lg" disabled><Spinner /> {label}</button>
          : dirty ? <button className="button primary full lg" onClick={() => { setQtyApplied(qty.trim()); setErr(null); }}>Update quote</button>
          : <ConfirmAction label={`Sell · ${fmtUsd6(d.estUsdcUsd6)}`} onConfirm={() => sell()} />}
      </div>
    </>}
  </div>;
}

export function SellDone({ sellId }: { sellId: string }) {
  const { navigate } = useApp();
  const s = useApi(`sellDone:${sellId}`, () => api.sellProgress(sellId), { pollMs: 2000 });
  const d = s.data;
  const done = d?.status === "done" || d?.status === "failed";
  useEffect(() => { if (done) refreshAll(); }, [done]);
  return <div className="page flow narrow">
    <FlowHead title={d?.status === "failed" ? "Sell failed" : done ? "Sold" : "Selling"} back="/holdings" />
    <ErrorState error={s.error} onRetry={s.reload} />
    <div className="center celebrate">
      <Coin3D size={132} />
      <p className="kicker">{d?.status === "failed" ? "Nothing was sold" : done ? "USDC in your Solana wallet" : "Confirming on Solana"}</p>
      <h1 className="h-hero">{d?.receivedUsd6 ? <>Sold for<br />{fmtUsd6(d.receivedUsd6)}</> : d?.status === "failed" ? "Try again" : "Selling…"}</h1>
      {d?.error && <p className="error">{d.error}</p>}
      {d?.exchange && d.status === "done" && <p className="sub">Sold on {d.exchange}</p>}
      {d?.explorerUrl && <a className="button secondary" href={d.explorerUrl} target="_blank" rel="noreferrer"><ExternalLink size={16} /> View on Solscan</a>}
    </div>
    <div className="dock">
      <button className="button primary full lg" onClick={() => navigate("/holdings")}>Back to holdings</button>
      {marketsOn && d?.assetId && <button className="button secondary full" onClick={() => navigate(`/markets/${encodeURIComponent(d.assetId)}`)}>Back to {assetName(d.assetId)}</button>}
    </div>
  </div>;
}

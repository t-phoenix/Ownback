"use client";

/** The Loans desk (D49): totals, open positions, what you can borrow against, and everything that happened. Plus a stock's borrow options. */
import { useState } from "react";
import { AlertTriangle, ChevronRight, ExternalLink, HandCoins, Layers } from "lucide-react";
import { useApp } from "../app-context";
import { useSession } from "../session-context";
import { ColorIcon } from "../color-icon";
import { Money, Monogram, Spinner } from "../ui";
import { Empty, ErrorState, Skeleton, SkeletonList } from "../states";
import { HeaderActions } from "../header-actions";
import { api, type Loan, type LoanHistory, type LoanStock } from "../../lib/api";
import { useApi } from "../../lib/use-api";
import { assetName, toneFor } from "../../lib/assets";
import { centsOf, fmtUsd6 } from "../../lib/money";
import { marketsOn } from "../../lib/flags";
import { afterAdding, bps, historyText, kaminoMix, lenderOf, loanTotals, partOf, usd6Of } from "../../lib/loans";
import { HealthPill, LtvMeter, Stack, tokensOf } from "./loans";

const $ = (v: bigint) => fmtUsd6(v.toString());
const enc = encodeURIComponent;
/** Most this lender gives on all of a stock that is free. */
const upTo = (s: LoanStock, venue: string) => { const l = lenderOf(s, venue); return l ? afterAdding(undefined, [partOf(s, l)]).roomUsd6 : 0n; };

export function Loans() {
  const { navigate } = useApp();
  const l = useApi("loans:all", api.loansAll);
  const m = useApi("loanstocks", api.loanStocks);
  const loans = l.data?.loans ?? [], t = loanTotals(loans), stocks = m.data?.assets ?? [];
  const mine = stocks.filter(s => usd6Of(s.freeValueUsd6) >= 10_000n);
  const mix = kaminoMix(stocks), kaminoLoan = loans.find(x => x.venue === "kamino");
  const together = mix.length ? afterAdding(kaminoLoan, mix.map(s => partOf(s, lenderOf(s, "kamino")!))).roomUsd6 : 0n;
  const best = mine.reduce((a, s) => { const x = Math.max(...s.lenders.map(q => Number(upTo(s, q.venue)))); return x > a ? x : a; }, 0);
  const could = together > BigInt(best) ? together : BigInt(best);
  return <div className="page ln">
    <header className="page-head">
      <div><p className="kicker">Borrow without selling</p><h1 className="h-page">Loans</h1></div>
      <div className="head-end">{mine.length > 0 && <button className="button primary" onClick={() => navigate(mix.length > 1 ? `/borrow?asset=${mix.map(s => enc(s.assetId)).join(",")}` : "/borrow")}><HandCoins size={17} /> Borrow</button>}<HeaderActions items={["activity"]} /></div>
    </header>
    <ErrorState error={l.error} onRetry={l.reload} />
    {!!l.data?.down?.length && <p className="callout"><AlertTriangle size={15} /> {l.data.down.join(" and ")} {l.data.down.length > 1 ? "aren't" : "isn't"} answering, so loans there are missing below. They are unchanged. <button className="link" onClick={l.reload}>Try again</button></p>}

    {l.loading && !l.data ? <Skeleton h={176} /> : l.data && <section className="card ln-hero" aria-label="Totals">
      <div className="ln-net"><p className="micro">Your stock in loans, after debt</p><Money cents={centsOf(t.net.toString())} className="alloc-num" />
        <p className="sub">{loans.length ? `${$(t.collateral)} locked − ${$(t.owed)} owed` : could >= 1_000_000n ? `Nothing borrowed. You could borrow up to ${$(could)}.` : "Nothing borrowed."}</p></div>
      <dl className="ln-stats">
        <div><dt>Locked stock</dt><dd>{$(t.collateral)}</dd></div>
        <div><dt>You owe</dt><dd>{$(t.owed)}</dd></div>
        <div><dt>Can still borrow</dt><dd>{$(t.room)}</dd></div>
        <div><dt>Interest rate</dt><dd>{t.owed > 0n ? `${bps(t.rateBps)} APR` : "—"}</dd></div>
        <div><dt>Interest so far</dt><dd>{$(t.interest)}</dd></div>
        <div><dt>Next 30 days</dt><dd>{t.owed > 0n ? `~${$(t.monthly)}` : "—"}</dd></div>
      </dl>
    </section>}

    <section className="block" aria-labelledby="ln-pos">
      <div className="block-head"><h2 id="ln-pos" className="h-section">Open positions</h2>{loans.length > 0 && <span className="sub">{loans.length} open</span>}</div>
      {l.loading && !l.data ? <SkeletonList rows={2} /> : loans.length ? <div className="ln-positions">{loans.map(x => <Position key={x.loanId} loan={x} />)}</div>
        : l.data && <Empty title="No open loans" body={mine.length ? "Lock stock you own, get USDC in your wallet, and repay whenever you like. You keep the stock." : "Own a stock from the list below and you can borrow USDC against it."} />}
    </section>

    <section className="block" aria-labelledby="ln-mk">
      <div className="block-head"><h2 id="ln-mk" className="h-section">What you can borrow against</h2></div>
      <ErrorState error={m.error} onRetry={m.reload} />
      {mix.length > 1 && <button className="card ln-together" onClick={() => navigate(`/borrow?asset=${mix.map(s => enc(s.assetId)).join(",")}`)}>
        <span className="borrow-icon"><Layers size={18} /></span>
        <span className="row-main"><span className="row-title">Use {mix.length} stocks together: borrow up to {$(together)}{kaminoLoan ? " more" : ""}</span><span className="row-sub wrap">On Kamino, {mix.map(s => s.token).join(" + ")} back one loan. One falling price matters less.</span></span>
        <ChevronRight size={16} className="row-chev" />
      </button>}
      {m.loading && !m.data ? <SkeletonList rows={4} /> : m.data && !stocks.length ? <Empty title="Lenders aren't answering" body="Try again in a minute."><button className="button secondary" onClick={m.reload}>Try again</button></Empty>
        : <div className="card list ln-table" role="table" aria-label="Stocks lenders take">
          <div className="ln-tr ln-th" role="row"><span role="columnheader">Stock</span><span role="columnheader">Lender</span><span role="columnheader">Borrow up to</span><span role="columnheader">Sold at</span><span role="columnheader">Interest</span><span role="columnheader">Left to lend</span><span role="columnheader">You could get</span></div>
          {stocks.map(s => <StockRows key={s.assetId} s={s} locked={loans.some(x => x.collateral.some(c => c.assetId === s.assetId))} />)}
        </div>}
      {m.data?.stale && <p className="fineprint">We couldn&apos;t read your wallet just now, so your free amounts may be out of date.</p>}
      <p className="fineprint">&ldquo;Borrow up to&rdquo; and &ldquo;Sold at&rdquo; compare what you owe with your stock&apos;s value. Rates change with demand. Your loan is with the lender, not Ownback, and you sign every step.</p>
    </section>

    <History />
  </div>;
}

function StockRows({ s, locked }: { s: LoanStock; locked: boolean }) {
  const { navigate } = useApp();
  const name = assetName(s.assetId, s.name), has = usd6Of(s.freeValueUsd6) >= 10_000n;
  return <div className="ln-stock" role="rowgroup">{s.lenders.map((x, i) => <button key={x.venue} role="row" className="ln-tr" disabled={!has && !marketsOn}
    aria-label={`${name}, ${x.label}: ${has ? "borrow" : "buy it first"}`} onClick={() => navigate(has ? `/borrow?asset=${enc(s.assetId)}&venue=${x.venue}` : `/markets/${enc(s.assetId)}`)}>
    <span role="cell" className={`ln-name ${i ? "again" : ""}`}><Monogram name={name} icon={s.icon} tone={toneFor(s.assetId)} size={36} /><span className="row-main"><span className="row-title">{name}</span><span className="row-sub">{has ? `${s.freeQty} ${s.token} free` : `${s.token} · ${locked ? "all in a loan" : "you have none"}`}</span></span></span>
    <span role="cell" data-l="Lender">{x.label}{x.paused && <span className="state-chip fill">Paused</span>}</span>
    <span role="cell" data-l="Borrow up to">{bps(x.maxLtvBps)}</span>
    <span role="cell" data-l="Sold at">{bps(x.liqLtvBps)}</span>
    <span role="cell" data-l="Interest">{bps(x.rateBps)}{x.recommended && s.lenders.length > 1 && <span className="state-chip good">Lowest</span>}</span>
    <span role="cell" data-l="Left to lend">{compact(x.availableUsd6)}</span>
    <span role="cell" data-l="You could get" className="ln-get">{has ? <b>{$(upTo(s, x.venue))}</b> : <span className="sub">{!marketsOn ? "—" : locked ? "Buy more" : "Buy first"}</span>}<ChevronRight size={15} className="row-chev" /></span>
  </button>)}</div>;
}
const compact = (u: string) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(Number(BigInt(u) / 1_000_000n));

/** One open loan with every detail, and its actions. */
function Position({ loan }: { loan: Loan }) {
  const { navigate } = useApp();
  const to = (d: string) => navigate(`/loans/${loan.loanId}?do=${d}`);
  const one = loan.collateral.length === 1 ? loan.collateral[0] : undefined, owes = usd6Of(loan.owedUsd6) > 0n;
  return <article className="card ln-position">
    <button className="ln-position-top" onClick={() => navigate(`/loans/${loan.loanId}`)} aria-label={`${tokensOf(loan)} loan on ${loan.venueLabel}, details`}>
      <Stack items={loan.collateral} />
      <span className="row-main"><span className="row-title">{tokensOf(loan)}</span><span className="row-sub">{loan.venueLabel}{loan.openedAt ? ` · since ${new Date(loan.openedAt).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}` : ""}</span></span>
      {owes ? <HealthPill h={loan.health} /> : <span className="state-chip">No debt</span>}<ChevronRight size={16} className="row-chev" />
    </button>
    <dl className="ln-stats four">
      <div><dt>You owe</dt><dd>{fmtUsd6(loan.owedUsd6)}</dd></div>
      <div><dt>Locked stock</dt><dd>{fmtUsd6(loan.collateralUsd6)}</dd></div>
      <div><dt>Interest</dt><dd>{bps(loan.rateBps)} APR <small>{fmtUsd6(loan.interestUsd6)} so far</small></dd></div>
      <div><dt>{one && loan.liqPriceUsd6 && owes ? `Sold if ${one.token} hits` : "Sold if stocks fall"}</dt><dd>{!owes ? "—" : one && loan.liqPriceUsd6 ? fmtUsd6(loan.liqPriceUsd6) : `−${bps(loan.dropToLiqBps)}`}{one && loan.liqPriceUsd6 && owes ? <small>now {fmtUsd6(one.priceUsd6)}</small> : null}</dd></div>
    </dl>
    <LtvMeter ltv={loan.ltvBps} max={loan.maxLtvBps} liq={loan.liqLtvBps} />
    <ul className="ln-col" aria-label="Locked stock">{loan.collateral.map(c => <li key={c.assetId}><Monogram name={assetName(c.assetId, c.name)} icon={c.icon} tone={toneFor(c.assetId)} size={28} /><span className="row-main"><b>{c.qty} {c.token}</b><span className="row-sub">{fmtUsd6(c.priceUsd6)} each · counts up to {bps(c.maxLtvBps)}</span></span><b>{fmtUsd6(c.valueUsd6)}</b></li>)}</ul>
    {loan.health === "at_risk" && owes && <p className="callout"><AlertTriangle size={14} /> A {bps(loan.dropToLiqBps)} drop sells your stock. Repay some or add stock.</p>}
    <div className="ln-acts">
      {owes && <button className="button primary sm" onClick={() => to("repay")}>Repay</button>}
      <button className="button secondary sm" disabled={usd6Of(loan.borrowRoomUsd6) < 10_000n} onClick={() => navigate(`/borrow?loan=${loan.loanId}`)}>Borrow more</button>
      <button className="button quiet sm" onClick={() => to("add")}>Add stock</button>
      <button className="button quiet sm" onClick={() => to("withdraw")}>Take back</button>
    </div>
  </article>;
}

/** Everything ever done with loans, open and closed, newest first. */
function History() {
  const h = useApi("loanhistory", () => api.loanHistory());
  const [more, setMore] = useState<{ items: LoanHistory[]; next: string | null; from: string } | null>(null);
  const [busy, setBusy] = useState(false), [bad, setBad] = useState(false);
  const top = h.data?.items ?? [], head = top[0]?.id ?? "";
  // A new first page (something just happened) starts the list again, so nothing shows twice.
  const rest = more && more.from === head ? more : null;
  const next = rest ? rest.next : h.data?.nextCursor ?? null, life = h.data?.lifetime;
  const load = async () => { setBusy(true); setBad(false); try { const p = await api.loanHistory(next!); setMore({ items: [...(rest?.items ?? []), ...p.items], next: p.nextCursor, from: head }); } catch { setBad(true); } finally { setBusy(false); } };
  return <section className="block" aria-labelledby="ln-hist">
    <div className="block-head"><h2 id="ln-hist" className="h-section">History</h2>{life && top.length > 0 && <span className="sub">{fmtUsd6(life.borrowedUsd6)} borrowed · {fmtUsd6(life.repaidUsd6)} repaid</span>}</div>
    <ErrorState error={h.error} onRetry={h.reload} />
    {h.loading && !h.data ? <SkeletonList rows={3} /> : h.data && !top.length ? <p className="sub">Every borrow, repayment and stock move shows here, with its Solana receipt.</p>
      : top.length > 0 && <div className="card list">{[...top, ...(rest?.items ?? [])].map(x => <HistoryRow key={x.id} h={x} link />)}</div>}
    {next && <button className="button secondary full ln-more" disabled={busy} onClick={load}>{busy ? <><Spinner /> Loading</> : "Show older"}</button>}
    {bad && <p className="error" role="alert">Couldn&apos;t load more. Try again.</p>}
  </section>;
}

const HISTORY_ICON = { open: "borrow", borrow: "borrow", repay: "funds", add: "keep", withdraw: "holdings", close: "rules" } as const;
export function HistoryRow({ h, link }: { h: LoanHistory; link?: boolean }) {
  const { navigate } = useApp();
  const t = historyText(h, u => fmtUsd6(u)), debt = BigInt(h.debtUsd6);
  const main = <><span className="row-title">{t.title}</span><span className="row-sub wrap">{[t.stocks, link ? h.venueLabel : "", new Date(h.at).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }), BigInt(h.feeUsd6 || "0") > 0n ? `setup ${fmtUsd6(h.feeUsd6)}` : ""].filter(Boolean).join(" · ")}</span></>;
  return <div className="row">
    <ColorIcon name={HISTORY_ICON[h.kind]} size={36} />
    {link ? <button className="row-main ln-hist-link" onClick={() => navigate(`/loans/${h.loanId}`)}>{main}</button> : <span className="row-main">{main}</span>}
    <span className="row-end">{debt !== 0n && <span className={`row-value ${debt > 0n ? "pos" : ""}`}>{debt > 0n ? "+" : "−"}{fmtUsd6(debt.toString().replace("-", ""))}</span>}
      {h.explorerUrl && <a className="fineprint" href={h.explorerUrl} target="_blank" rel="noreferrer" aria-label={`${t.title} on Solscan`}><ExternalLink size={13} /> Solscan</a>}</span>
  </div>;
}

/** Any page about one stock: which lenders take it, on what terms, what you'd get, and the loan it's in. Hidden when no lender takes it. */
export function LoanOptions({ assetId }: { assetId: string }) {
  const { navigate } = useApp();
  const { me } = useSession();
  const l = useApi(me?.loans ? "loans" : null, api.loans);
  const m = useApi(me?.loans ? "loanstocks" : null, api.loanStocks);
  const s = m.data?.assets.find(x => x.assetId === assetId);
  const loans = l.data?.loans ?? [], inLoans = loans.filter(x => x.collateral.some(c => c.assetId === assetId));
  if (!me?.loans || !s && !inLoans.length) return null;
  const has = !!s && usd6Of(s.freeValueUsd6) >= 10_000n, token = s?.token ?? inLoans[0]!.collateral.find(c => c.assetId === assetId)!.token;
  const mix = s && has && lenderOf(s, "kamino") ? [s, ...kaminoMix(m.data!.assets).filter(x => x !== s)].slice(0, 5) : [];
  const kaminoLoan = loans.find(x => x.venue === "kamino");
  return <section className="block" aria-labelledby="ln-opt">
    <div className="block-head"><h2 id="ln-opt" className="h-section">Borrow against {token}</h2><button className="link" onClick={() => navigate("/loans")}>All loans <ChevronRight size={15} /></button></div>
    <div className="card list">
      {inLoans.map(x => <button key={x.loanId} className="row" onClick={() => navigate(`/loans/${x.loanId}`)}>
        <ColorIcon name="borrow" size={36} /><span className="row-main"><span className="row-title">{x.collateral.find(c => c.assetId === assetId)!.qty} {token} in a loan <HealthPill h={x.health} /></span><span className="row-sub wrap">{x.venueLabel} · you owe {fmtUsd6(x.owedUsd6)}{x.collateral.length > 1 ? ` on ${tokensOf(x)}` : ""}</span></span><ChevronRight size={16} className="row-chev" />
      </button>)}
      {s?.lenders.map(x => { const most = upTo(s, x.venue); return <div key={x.venue} className="row">
        <span className="row-main"><span className="row-title">{x.label} {x.recommended && s.lenders.length > 1 && <span className="state-chip good">Lowest rate</span>}{x.paused && <span className="state-chip fill">Paused</span>}</span><span className="row-sub wrap">{has ? <>Up to <b>{$(most)}</b> · </> : ""}{bps(x.rateBps)} APR · {has ? "" : "borrow "}up to {bps(x.maxLtvBps)} of its value · sold at {bps(x.liqLtvBps)}</span></span>
        {has && <button className="button secondary sm" onClick={() => navigate(`/borrow?asset=${enc(assetId)}&venue=${x.venue}`)}>Borrow</button>}
      </div>; })}
      {mix.length > 1 && <button className="row" onClick={() => navigate(`/borrow?asset=${mix.map(x => enc(x.assetId)).join(",")}`)}>
        <span className="borrow-icon"><Layers size={18} /></span><span className="row-main"><span className="row-title">Together with {mix.slice(1).map(x => x.token).join(", ")}</span><span className="row-sub wrap">Up to <b>{$(afterAdding(kaminoLoan, mix.map(x => partOf(x, lenderOf(x, "kamino")!))).roomUsd6)}</b> on one Kamino loan</span></span><ChevronRight size={16} className="row-chev" />
      </button>}
    </div>
    {s && <p className="fineprint">{has ? `Get USDC and keep your ${token}. It stays locked until you repay.` : inLoans.length ? `All your ${token} is in a loan.` : `Own some ${token} first; then you can borrow USDC against it without selling.`}</p>}
  </section>;
}

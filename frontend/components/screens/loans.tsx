"use client";

/** D49: borrow USDC against your stocks (Jupiter Lend, Kamino Lend). Lives inside Holdings: Borrow page, Loan page, and small cards. */
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, ExternalLink, HandCoins, Lock } from "lucide-react";
import { useApp } from "../app-context";
import { ConfirmAction, Monogram, Sheet, Spinner } from "../ui";
import { Empty, ErrorState, Skeleton, SkeletonList } from "../states";
import { api, type Loan, type LoanCollateral, type LoanHealth, type LoanLender } from "../../lib/api";
import { useApi, refreshAll } from "../../lib/use-api";
import { assetName, toneFor } from "../../lib/assets";
import { fmtUsd6 } from "../../lib/money";
import { decimalToRaw, dollarsToUsd6, rawToDecimal, usd6ToDollarsInput } from "../../lib/amounts";
import {
  LTV_BUFFER_BPS, bps, dropToLiqBps, healthBand, healthLabel, liqPriceUsd6, loanErrorCopy, ltvBps, maxDebtUsd6, monthlyInterestUsd6,
  phaseLabel, runLoanOp, usd6Of, valueOf, type LoanPhase,
} from "../../lib/loans";
import { FlowHead } from "./home";

const fmt = (u: string) => fmtUsd6(u);
const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`;
const tokensOf = (l: Loan) => l.collateral.map(c => c.token).join(" + ") || "Loan";

export function HealthPill({ h }: { h: LoanHealth }) {
  return <span className={`state-chip health-${h}`}>{h === "at_risk" && <AlertTriangle size={12} />}{healthLabel[h]}</span>;
}

/** LTV bar: fill = owed ÷ stock value. Ticks at the lender's max and where it sells your stock. */
export function LtvMeter({ ltv, max, liq }: { ltv: number; max: number; liq: number }) {
  const scale = Math.max(liq, 1) / 0.82; // liquidation sits ~82% along the bar
  const at = (b: number) => `${Math.min(100, (b / scale) * 100)}%`;
  return <div className="ltv">
    <div className={`ltv-bar health-${healthBand(ltv, liq)}`} role="img" aria-label={`Loan to value ${bps(ltv)}. Max ${bps(max)}. Sold at ${bps(liq)}.`}>
      <i style={{ width: at(ltv) }} />
      <b className="ltv-tick" style={{ left: at(max) }} />
      <b className="ltv-tick liq" style={{ left: at(liq) }} />
    </div>
    <div className="ltv-legend"><span>Borrowed {bps(ltv)} of value</span><span>Max {bps(max)}</span><span className="neg">Sold at {bps(liq)}</span></div>
  </div>;
}

function Stack({ items }: { items: LoanCollateral[] }) {
  return <span className="mono-stack">{items.slice(0, 3).map(c => <Monogram key={c.assetId} name={assetName(c.assetId, c.name)} icon={c.icon} tone={toneFor(c.assetId)} size={36} />)}</span>;
}

export function LoanCard({ loan }: { loan: Loan }) {
  const { navigate } = useApp();
  return <button className="row" onClick={() => navigate(`/loans/${loan.loanId}`)}>
    <Stack items={loan.collateral} />
    <span className="row-main"><span className="row-title">{tokensOf(loan)} <HealthPill h={loan.health} /></span><span className="row-sub">{loan.venueLabel} · {bps(loan.rateBps)} APR</span></span>
    <span className="row-end"><span className="row-value">{fmtUsd6(loan.owedUsd6)}</span><span className="row-sub">owed</span></span>
    <ChevronRight size={16} className="row-chev" />
  </button>;
}

/** Holdings list: one card per open loan, at the top. Nothing when loans are off or none are open. */
export function LoansSection() {
  const l = useApi("loans", api.loans);
  if (!l.data?.enabled || !l.data.loans.length) return null;
  return <section className="block" id="loans" aria-labelledby="loans-h">
    <div className="block-head"><h2 id="loans-h" className="h-section"><HandCoins size={17} /> Loans</h2><span className="sub">{fmtUsd6(l.data.owedUsd6)} owed</span></div>
    <div className="card list">{l.data.loans.map(x => <LoanCard key={x.loanId} loan={x} />)}</div>
  </section>;
}

/** Holding page: the loan this stock is in, or how much it could borrow. Hidden when the stock has no lender. */
export function BorrowCard({ assetId, token }: { assetId: string; token: string }) {
  const { navigate } = useApp();
  const l = useApi("loans", api.loans);
  const on = !!l.data?.enabled;
  const m = useApi(on ? `loanmk:${assetId}` : null, () => api.loanMarkets(assetId));
  const inLoan = l.data?.loans.find(x => x.collateral.some(c => c.assetId === assetId));
  if (inLoan) return <button className="card borrow-card" onClick={() => navigate(`/loans/${inLoan.loanId}`)}>
    <span className="borrow-icon"><Lock size={18} /></span>
    <span className="row-main"><span className="row-title">{inLoan.collateral.find(c => c.assetId === assetId)?.qty} {token} in a loan <HealthPill h={inLoan.health} /></span>
      <span className="row-sub">{fmtUsd6(inLoan.owedUsd6)} owed on {inLoan.venueLabel}</span></span>
    <ChevronRight size={16} className="row-chev" />
  </button>;
  const d = m.data;
  const open = d?.lenders.filter(x => !x.paused) ?? [];
  if (!d || !d.lenders.length) return null;
  const best = Math.max(0, ...d.lenders.map(x => x.maxLtvBps));
  const most = maxDebtUsd6(valueOf(BigInt(d.freeRaw), d.decimals, usd6Of(d.priceUsd6)), best - LTV_BUFFER_BPS);
  const rate = Math.min(...(open.length ? open : d.lenders).map(x => x.rateBps));
  if (most < 1_000_000n) return null;
  return <section className="card borrow-card">
    <span className="borrow-icon"><HandCoins size={18} /></span>
    <span className="row-main"><span className="row-title">Borrow up to {fmtUsd6(most.toString())} against your {token}</span>
      <span className="row-sub">Keep your shares. From {bps(rate)} APR, repay any time.</span></span>
    <button className="button secondary sm" onClick={() => navigate(`/borrow?asset=${encodeURIComponent(assetId)}`)}>Borrow</button>
  </section>;
}

/** Home, top of the main column: one line per at-risk loan. */
export function LoanBanner() {
  const { navigate } = useApp();
  const l = useApi("loans", api.loans);
  const risky = l.data?.enabled ? l.data.loans.filter(x => x.health === "at_risk") : [];
  return <>{risky.map(x => <button key={x.loanId} className="callout risk-banner" onClick={() => navigate(`/loans/${x.loanId}`)}>
    <AlertTriangle size={16} /><span>Your {tokensOf(x)} loan is at risk: a {bps(x.dropToLiqBps)} drop sells your stock. Repay some or add stock.</span><ChevronRight size={16} />
  </button>)}</>;
}

/** Home side column: your loans, or a hint to borrow against the biggest stock you hold (≥ $20). */
export function LoansHomeCard({ top }: { top?: { assetId: string; token?: string; valueUsd6: string }[] }) {
  const { navigate } = useApp();
  const l = useApi("loans", api.loans);
  const pick = l.data?.enabled && !l.data.loans.length ? top?.find(h => h.token && h.assetId !== "usdc" && h.assetId !== "usdc-sol" && BigInt(h.valueUsd6) >= 20_000_000n) : undefined;
  const m = useApi(pick ? `loanmk:${pick.assetId}` : null, () => api.loanMarkets(pick!.assetId));
  if (!l.data?.enabled) return null;
  if (l.data.loans.length) {
    const worst = l.data.loans[0]!; // server sorts worst health first
    return <section className="card loans-peek" aria-labelledby="loans-peek">
      <div className="block-head tight"><h2 id="loans-peek" className="h-card">Loans</h2><HealthPill h={worst.health} /></div>
      <p className="holding-num">{fmtUsd6(l.data.owedUsd6)}</p>
      <p className="sub">owed on {l.data.loans.length} loan{l.data.loans.length > 1 ? "s" : ""} · {tokensOf(worst)} on {worst.venueLabel}</p>
      <button className="button secondary full" onClick={() => navigate(l.data!.loans.length > 1 ? "/holdings#loans" : `/loans/${worst.loanId}`)}>{l.data.loans.length > 1 ? "See loans" : "See loan"}</button>
    </section>;
  }
  const d = m.data;
  if (!d?.lenders.length) return null;
  const most = maxDebtUsd6(valueOf(BigInt(d.freeRaw), d.decimals, usd6Of(d.priceUsd6)), Math.max(...d.lenders.map(x => x.maxLtvBps)) - LTV_BUFFER_BPS);
  if (most < 5_000_000n) return null;
  return <section className="card loans-peek hint" aria-labelledby="loans-hint">
    <span className="borrow-icon"><HandCoins size={18} /></span>
    <h2 id="loans-hint" className="h-card">Need cash?</h2>
    <p className="sub">Borrow up to <b>{fmtUsd6(most.toString())}</b> against your {d.token} without selling. Repay any time.</p>
    <button className="button secondary full" onClick={() => navigate(`/borrow?asset=${encodeURIComponent(d.assetId)}`)}>See what you can borrow</button>
  </section>;
}

/* ───────── Borrow page ───────── */

export function Borrow({ assetId, loanId }: { assetId: string; loanId?: string }) {
  const { navigate, notify } = useApp();
  const m = useApi(`loanmk:${assetId}`, () => api.loanMarkets(assetId));
  const ln = useApi(loanId ? `loan:${loanId}` : null, () => api.loan(loanId!));
  const loan = ln.data && !ln.data.closed ? ln.data : undefined;
  const d = m.data;
  const lenders = (d?.lenders ?? []).filter(x => !loan || x.venue === loan.venue);
  const [venue, setVenue] = useState<string | null>(null);
  const lender: LoanLender | undefined = lenders.find(x => x.venue === venue) ?? lenders.find(x => x.recommended) ?? lenders[0];
  const more = !!loan; // Borrow more on an open loan: no new stock.

  const [qty, setQty] = useState<string | null>(null);
  const [amt, setAmt] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [phase, setPhase] = useState<LoanPhase | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ loanId: string; url?: string; usd6: string } | null>(null);

  const free = BigInt(d?.freeRaw ?? "0");
  const colRaw = more ? 0n : (() => { const r = qty == null ? free : decimalToRaw(qty, d?.decimals ?? 6); return r != null && r <= free ? r : -1n; })();
  const price = usd6Of(d?.priceUsd6);
  const addValue = colRaw > 0n ? valueOf(colRaw, d!.decimals, price) : 0n;
  // Kamino keeps one account per wallet: a new stock joins the loan already there.
  const exKamino = !more && lender?.venue === "kamino" && lender.loanId ? lender.loanId : undefined;
  const ex = useApi(exKamino ? `loan:${exKamino}` : null, () => api.loan(exKamino!));
  const existing = loan ?? (ex.data && !ex.data.closed ? ex.data : undefined);
  const owedBefore = usd6Of(existing?.owedUsd6), colBefore = usd6Of(existing?.collateralUsd6);
  const maxLtv = (more ? loan!.maxLtvBps : lender?.maxLtvBps ?? 0) - LTV_BUFFER_BPS;
  const liq = more ? loan!.liqLtvBps : lender?.liqLtvBps ?? 0;
  let room = maxDebtUsd6(colBefore + addValue, maxLtv) - owedBefore;
  if (lender && usd6Of(lender.availableUsd6) < room) room = usd6Of(lender.availableUsd6);
  if (room < 0n) room = 0n;
  const fee = more ? 0n : usd6Of(lender?.setupFeeUsd6);
  const minFirst = more ? 10_000n : (() => { const a = usd6Of(lender?.minBorrowUsd6), b = fee > 0n ? fee + 1_000_000n : 0n; return a > b ? a : b; })();
  const defAmt = ((room / 2n) / 10_000n) * 10_000n; // half the room: starts in Safe
  const debt = amt == null ? defAmt : BigInt(dollarsToUsd6(amt) ?? "-1");
  const owedAfter = owedBefore + (debt > 0n ? debt : 0n), colAfter = colBefore + addValue;
  const ltv = ltvBps(owedAfter, colAfter);
  const band = healthBand(ltv, liq);
  const oneStock = more ? loan!.collateral.length === 1 : !existing || existing.collateral.every(c => c.assetId === assetId);
  const rawAfter = colRaw + BigInt(existing?.collateral.find(c => c.assetId === assetId)?.raw ?? "0");
  const liqPrice = oneStock && d ? liqPriceUsd6(owedAfter, more ? BigInt(loan!.collateral[0]?.raw ?? "0") : rawAfter, d.decimals, liq) : 0n;
  const drop = dropToLiqBps(ltv, liq);
  const receive = debt - fee;
  const paused = !!lender?.paused;
  const token = d?.token ?? "";

  useEffect(() => { setOk(false); }, [band]);
  const bad = !lender ? "No lender takes this stock yet."
    : colRaw < 0n ? `Enter up to ${d?.freeQty} ${token}.`
    : !more && colRaw === 0n ? `You need some ${token} in your wallet to borrow against.`
    : debt < 0n ? "Enter dollars and cents."
    : debt > room ? `The most you can borrow is ${fmtUsd6(room.toString())}.`
    : debt < minFirst ? `Borrow at least ${fmtUsd6(minFirst.toString())}.`
    : null;
  const busy = !!phase;

  const go = async () => {
    if (bad || busy || !lender) return;
    setErr(null);
    try {
      const r = await runLoanOp(more
        ? { kind: "borrow", loanId: loan!.loanId, usd6: debt.toString() }
        : { kind: "open", venue: lender.venue, assetId, ...(qty != null ? { colQty: rawToDecimal(colRaw, d!.decimals) } : {}), usd6: debt.toString(), ...(fee > 0n ? { maxFeeUsd6: fee.toString() } : {}) }, setPhase);
      refreshAll(); notify("Borrowed");
      setDone({ loanId: r.loanId, url: r.explorerUrl, usd6: receive.toString() });
    } catch (e) { setErr(loanErrorCopy(e, fmt)); m.reload(); }
    finally { setPhase(null); }
  };

  const back = loanId ? `/loans/${loanId}` : `/holdings/${encodeURIComponent(assetId)}`;
  if (done) return <div className="page flow narrow">
    <div className="center celebrate">
      <span className="borrow-done"><HandCoins size={34} /></span>
      <p className="kicker">USDC is in your Solana wallet</p>
      <h1 className="h-hero">You got {fmtUsd6(done.usd6)}</h1>
      <p className="sub">Your {token} stays yours, locked in the loan until you repay.</p>
      {done.url && <a className="button secondary" href={done.url} target="_blank" rel="noreferrer"><ExternalLink size={16} /> View on Solscan</a>}
    </div>
    <div className="dock"><button className="button primary full lg" onClick={() => navigate(`/loans/${done.loanId}`)}>See your loan</button></div>
  </div>;

  return <div className="page flow narrow">
    <FlowHead title={more ? "Borrow more" : `Borrow against ${token || "your stock"}`} back={back} />
    <ErrorState error={m.error ?? ln.error} onRetry={() => { m.reload(); ln.reload(); }} />
    {m.loading && !d && <SkeletonList rows={3} />}
    {d && !lenders.length && <Empty title="No lender for this stock yet" body={`Jupiter Lend and Kamino don't take ${token} as collateral right now.`} />}
    {d && lender && <>
      {!more && <>
        <p className="lede left">Borrow USDC and keep your {token}. It&apos;s locked as collateral until you repay. If its price falls too far, the lender sells some of it.</p>
        <div className="card list lender-pick" role="radiogroup" aria-label="Lender">
          {lenders.map(x => <button key={x.venue} role="radio" aria-checked={x.venue === lender.venue} className={`row ${x.venue === lender.venue ? "on" : ""}`} disabled={busy} onClick={() => setVenue(x.venue)}>
            <span className="row-main"><span className="row-title">{x.label} {x.recommended && <span className="state-chip good">Recommended</span>}{x.paused && <span className="state-chip fill">Paused</span>}</span>
              <span className="row-sub">{bps(x.rateBps)} APR · borrow up to {bps(x.maxLtvBps)} · sold at {bps(x.liqLtvBps)}{x.loanId ? " · adds to your loan" : ""}</span></span>
            <span className={`radio ${x.venue === lender.venue ? "on" : ""}`} aria-hidden="true" />
          </button>)}
        </div>
        <label className="field" htmlFor="col-qty" style={{ marginTop: 16 }}>{token} to lock
          <div className="btn-row" style={{ marginTop: 0 }}>
            <input id="col-qty" inputMode="decimal" value={qty ?? d.freeQty} disabled={busy} onChange={e => { setQty(e.target.value); setAmt(null); }} />
            <button type="button" className="chip" disabled={busy} onClick={() => { setQty(null); setAmt(null); }}>All</button>
          </div>
        </label>
        <p className="fineprint">{d.freeQty} {token} in your wallet · worth {fmtUsd6(valueOf(free, d.decimals, price).toString())}</p>
      </>}

      <section className="card amount-card" style={{ marginTop: 16 }}>
        <label className="field" htmlFor="debt">Borrow (USDC)
          <input id="debt" inputMode="decimal" value={amt ?? usd6ToDollarsInput(defAmt.toString())} disabled={busy || room <= 0n} onChange={e => setAmt(e.target.value)} />
        </label>
        <input className="range" type="range" min={0} max={Number(room / 10_000n)} step={1} value={Number((debt > 0n ? (debt > room ? room : debt) : 0n) / 10_000n)} disabled={busy || room <= 0n}
          aria-label="Borrow amount" style={{ ["--p" as string]: `${room > 0n ? Number((debt > 0n ? (debt > room ? room : debt) : 0n) * 100n / room) : 0}%` }}
          onChange={e => setAmt(usd6ToDollarsInput((BigInt(e.target.value) * 10_000n).toString()))} />
        <div className="range-ends"><span>$0</span><span>Max {fmtUsd6(room.toString())}</span></div>
        <LtvMeter ltv={ltv} max={maxLtv + LTV_BUFFER_BPS} liq={liq} />
        <p className={`band-line health-${band}`}><HealthPill h={band} /> {band === "safe" ? "Plenty of room if prices dip." : band === "watch" ? "A normal dip could put this at risk." : "A small drop could sell your stock."}</p>
      </section>

      <section className="card summary">
        <div className="summary-line"><span>{liqPrice > 0n ? `Sold if ${token} falls to` : "Sold if your stocks fall"}</span><strong className={band === "at_risk" ? "neg" : ""}>{liqPrice > 0n ? `${fmtUsd6(liqPrice.toString())} (−${bps(drop)})` : `−${bps(drop)}`}</strong></div>
        <div className="summary-line"><span>Interest at {bps(lender.rateBps)}</span><strong>~{fmtUsd6(monthlyInterestUsd6(debt > 0n ? debt : 0n, lender.rateBps).toString())} a month</strong></div>
        {fee > 0n && <div className="summary-line"><span>Account setup (once)</span><strong>{fmtUsd6(fee.toString())}</strong></div>}
        <div className="summary-line"><span>Solana fees</span><strong>Paid by Ownback</strong></div>
        <div className="summary-line"><span>You get</span><strong className="pos">{fmtUsd6((receive > 0n ? receive : 0n).toString())} USDC</strong></div>
        <p className="sub">Into your Solana wallet. Repay from Solana USDC any time; interest adds up every second.</p>
      </section>

      {paused && <p className="callout"><AlertTriangle size={14} /> {lender.label} has paused borrowing for {token} while the US market opens or closes, or over the weekend when prices don&apos;t move. Try again in a few minutes.</p>}
      {band === "at_risk" && !bad && <label className="risk-ack"><input type="checkbox" className="tick" checked={ok} onChange={e => setOk(e.target.checked)} /> <span>I understand my {token} is sold if it falls {bps(drop)}.</span></label>}
      {(err || (bad && (amt != null || qty != null))) && <p className="error" role="alert">{err ?? bad}</p>}
      <div className="dock">
        {busy ? <button className="button primary full lg" disabled><Spinner /> {phaseLabel(phase)}</button>
          : <ConfirmAction label={`Borrow ${fmtUsd6((debt > 0n ? debt : 0n).toString())}`} onConfirm={() => { if (!bad && !paused && (band !== "at_risk" || ok)) void go(); else setErr(bad ?? (paused ? "Borrowing is paused for a few minutes." : "Tick the box to confirm you understand the risk.")); }} />}
        <p className="fineprint center">Loans are with {lender.label}, not Ownback. You sign every step.</p>
      </div>
    </>}
  </div>;
}

/* ───────── Loan page ───────── */

type Mode = "repay" | "add" | "withdraw" | "close";

export function LoanPage({ loanId }: { loanId: string }) {
  const { navigate } = useApp();
  const l = useApi(`loan:${loanId}`, () => api.loan(loanId));
  const [mode, setMode] = useState<Mode | null>(null);
  const d = l.data;
  const loan = d && !d.closed ? d : undefined;
  const single = loan?.collateral.length === 1 ? loan.collateral[0] : undefined;
  const kindTitle: Record<string, string> = { open: "Opened", borrow: "Borrowed", repay: "Repaid", add: "Added stock", withdraw: "Took stock back", close: "Closed" };
  return <div className="page flow wide">
    <FlowHead title={loan ? `${tokensOf(loan)} loan` : "Loan"} kicker={loan?.venueLabel} back="/holdings" />
    <ErrorState error={l.error} onRetry={l.reload} />
    {l.loading && !d && <Skeleton h={160} />}
    {d?.closed && <Empty title="This loan is closed" body="You repaid it and took your stock back." />}
    {loan && <div className="two-col">
      <div>
        <section className="card loan-hero">
          <div className="loan-hero-top">
            <div><p className="micro">You owe</p><p className="holding-num">{fmtUsd6(loan.owedUsd6)}</p>
              <p className="sub">{fmtUsd6(loan.principalUsd6)} borrowed + {fmtUsd6(loan.interestUsd6)} interest · {bps(loan.rateBps)} APR, variable</p></div>
            <HealthPill h={loan.health} />
          </div>
          <LtvMeter ltv={loan.ltvBps} max={loan.maxLtvBps} liq={loan.liqLtvBps} />
          <p className={`band-line health-${loan.health}`}>{single && loan.liqPriceUsd6
            ? <>Sold if {single.token} falls to <b>{fmtUsd6(loan.liqPriceUsd6)}</b> (−{bps(loan.dropToLiqBps)} from {fmtUsd6(single.priceUsd6)}).</>
            : <>Sold if your stocks fall <b>{bps(loan.dropToLiqBps)}</b> together.</>}</p>
          {loan.health === "at_risk" && <p className="callout"><AlertTriangle size={14} /> Repay some or add stock to keep this loan safe.</p>}
        </section>
        <div className="dock-row loan-actions">
          <button className="button primary" onClick={() => setMode("repay")}>Repay</button>
          <button className="button secondary" disabled={usd6Of(loan.borrowRoomUsd6) < 10_000n} onClick={() => navigate(`/borrow?asset=${encodeURIComponent(loan.collateral[0]?.assetId ?? "")}&loan=${loan.loanId}`)}>Borrow more</button>
        </div>
        <div className="dock-row loan-actions">
          <button className="button quiet" onClick={() => setMode("add")}>Add stock</button>
          <button className="button quiet" onClick={() => setMode("withdraw")}>Take back</button>
          <button className="button quiet" onClick={() => setMode("close")}>Close loan</button>
        </div>

        <section className="block" aria-labelledby="col-h">
          <div className="block-head"><h2 id="col-h" className="h-section">Locked as collateral</h2><span className="sub">{fmtUsd6(loan.collateralUsd6)}</span></div>
          <div className="card list">{loan.collateral.map(c => <button key={c.assetId} className="row" onClick={() => navigate(`/holdings/${encodeURIComponent(c.assetId)}`)}>
            <Monogram name={assetName(c.assetId, c.name)} icon={c.icon} tone={toneFor(c.assetId)} />
            <span className="row-main"><span className="row-title">{assetName(c.assetId, c.name)}</span><span className="row-sub">{c.qty} {c.token} · {fmtUsd6(c.priceUsd6)} each</span></span>
            <span className="row-end"><span className="row-value">{fmtUsd6(c.valueUsd6)}</span></span>
            <ChevronRight size={16} className="row-chev" />
          </button>)}</div>
        </section>
      </div>
      <div>
        <section className="block" aria-labelledby="hist-h">
          <div className="block-head"><h2 id="hist-h" className="h-section">History</h2></div>
          {!loan.history.length ? <p className="sub">Steps show here once they confirm.</p> : <div className="card list">{loan.history.map(h => <div key={h.id} className="row">
            <span className="row-main"><span className="row-title">{kindTitle[h.kind] ?? h.kind}{BigInt(h.debtUsd6) !== 0n ? ` ${fmtUsd6(h.debtUsd6.replace("-", ""))}` : ""}</span>
              <span className="row-sub">{new Date(h.at).toLocaleDateString([], { day: "numeric", month: "short" })}{h.qty ? ` · ${h.qty.replace("-", "")} ${h.token}` : ""}{BigInt(h.feeUsd6 || "0") > 0n ? ` · setup ${fmtUsd6(h.feeUsd6)}` : ""}</span></span>
            {h.explorerUrl && <a className="fineprint" href={h.explorerUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Solscan</a>}
          </div>)}</div>}
        </section>
        <p className="fineprint">Your loan is with {loan.venueLabel}, not Ownback.{loan.account && loan.explorerUrl ? <> Account <a href={loan.explorerUrl} target="_blank" rel="noreferrer">{short(loan.account)} <ExternalLink size={12} /></a>.</> : null} Rates change with demand. xStock prices pause on weekends and US holidays.</p>
      </div>
    </div>}
    {loan && <LoanSheet loan={loan} usdcFree={d?.usdcFreeUsd6 ?? null} mode={mode} onClose={() => setMode(null)} onDone={closed => { setMode(null); refreshAll(); if (closed) navigate("/holdings"); else l.reload(); }} />}
  </div>;
}

function LoanSheet({ loan, usdcFree, mode, onClose, onDone }: { loan: Loan; usdcFree: string | null; mode: Mode | null; onClose: () => void; onDone: (closed: boolean) => void }) {
  const { navigate, notify } = useApp();
  const [all, setAll] = useState(true);
  const [amt, setAmt] = useState("");
  const [asset, setAsset] = useState(loan.collateral[0]?.assetId ?? "");
  const [qty, setQty] = useState("");
  const [phase, setPhase] = useState<LoanPhase | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const c = loan.collateral.find(x => x.assetId === asset) ?? loan.collateral[0];
  const mk = useApi(mode === "add" && c ? `loanmk:${c.assetId}` : null, () => api.loanMarkets(c!.assetId));
  useEffect(() => { setErr(null); setAmt(""); setQty(""); setAll(true); }, [mode]);
  const owed = usd6Of(loan.owedUsd6), col = usd6Of(loan.collateralUsd6);
  const wallet = usdcFree == null ? null : BigInt(usdcFree);
  const decimals = c?.decimals ?? 6;
  const price = usd6Of(c?.priceUsd6);

  const view = useMemo(() => {
    if (mode === "repay") {
      const pay = all ? owed : BigInt(dollarsToUsd6(amt) ?? "-1");
      const need = all ? owed + 10_000n : pay;
      return { pay, need, ltv: ltvBps(owed - (pay > 0n ? pay : 0n), col), bad: pay <= 0n ? "Enter dollars and cents." : pay > owed ? "That's more than you owe. Tap Pay all instead." : null };
    }
    if (mode === "close") return { pay: owed, need: owed > 0n ? owed + 10_000n : 0n, ltv: 0, bad: null };
    const cap = mode === "add" ? BigInt(mk.data?.freeRaw ?? "0") : BigInt(c?.withdrawableRaw ?? "0");
    const raw = qty === "" ? cap : decimalToRaw(qty, decimals) ?? -1n;
    const delta = valueOf(raw > 0n ? raw : 0n, decimals, price);
    const ltv = ltvBps(owed, mode === "add" ? col + delta : col - delta);
    return { raw, cap, ltv, pay: 0n, need: 0n, bad: raw <= 0n ? (cap === 0n ? (mode === "add" ? `No free ${c?.token} in your wallet.` : "Repay some first to free up stock.") : "Enter an amount.") : raw > cap ? `Up to ${rawToDecimal(cap, decimals)} ${c?.token}.` : null };
  }, [mode, all, amt, qty, owed, col, mk.data, c, decimals, price]);
  const short = wallet != null && view.need > wallet;

  const go = async () => {
    if (!mode || view.bad || short) return;
    setErr(null);
    try {
      const base = { loanId: loan.loanId };
      const body = mode === "repay" ? { ...base, kind: "repay" as const, ...(all ? { all: true } : { usd6: view.pay.toString() }) }
        : mode === "close" ? { ...base, kind: "close" as const }
        : { ...base, kind: mode, venue: loan.venue, assetId: c!.assetId, ...(qty === "" ? (mode === "withdraw" ? { all: view.cap === BigInt(c!.raw) } : {}) : { colQty: rawToDecimal(view.raw!, decimals) }) };
      await runLoanOp(body, setPhase);
      notify(mode === "repay" ? "Repaid" : mode === "close" ? "Loan closed" : mode === "add" ? "Stock added" : "Stock is back in your wallet");
      onDone(mode === "close");
    } catch (e) { setErr(loanErrorCopy(e, fmt)); }
    finally { setPhase(null); }
  };

  const title = mode === "repay" ? "Repay" : mode === "add" ? "Add stock" : mode === "withdraw" ? "Take stock back" : "Close loan";
  const band = healthBand(view.ltv, loan.liqLtvBps);
  return <Sheet open={!!mode} onClose={() => { if (!phase) onClose(); }} title={title}>
    {mode === "repay" && <>
      <div className="segmented" role="tablist">
        <button className={all ? "on" : ""} onClick={() => setAll(true)}>Pay all {fmtUsd6(loan.owedUsd6)}</button>
        <button className={!all ? "on" : ""} onClick={() => setAll(false)}>Some</button>
      </div>
      {!all && <label className="field" htmlFor="repay-amt" style={{ marginTop: 12 }}>Amount (USDC)<input id="repay-amt" inputMode="decimal" value={amt} placeholder={usd6ToDollarsInput(loan.owedUsd6)} onChange={e => setAmt(e.target.value)} /></label>}
      {all && <p className="fineprint">Interest runs to the second, so we keep 1¢ spare. Your stock stays locked; use Close loan to take it back too.</p>}
    </>}
    {(mode === "add" || mode === "withdraw") && <>
      {loan.collateral.length > 1 && <div className="chip-row">{loan.collateral.map(x => <button key={x.assetId} className={`chip sm ${x.assetId === c?.assetId ? "on" : ""}`} onClick={() => { setAsset(x.assetId); setQty(""); }}>{x.token}</button>)}</div>}
      <label className="field" htmlFor="col-amt" style={{ marginTop: 12 }}>{c?.token} {mode === "add" ? "to add" : "to take back"}
        <div className="btn-row" style={{ marginTop: 0 }}>
          <input id="col-amt" inputMode="decimal" value={qty} placeholder={rawToDecimal(view.cap ?? 0n, decimals)} onChange={e => setQty(e.target.value)} />
          <button type="button" className="chip" onClick={() => setQty("")}>Max</button>
        </div>
      </label>
      <p className="fineprint">{mode === "add" ? `${mk.data?.freeQty ?? "…"} ${c?.token} free in your wallet.` : `Up to ${rawToDecimal(view.cap ?? 0n, decimals)} ${c?.token} keeps the loan within its limit.`}{loan.venue === "kamino" && mode === "add" ? " To add another stock, open Borrow from that stock's page." : ""}</p>
    </>}
    {mode === "close" && <section className="card summary" style={{ marginTop: 0 }}>
      <div className="summary-line"><span>You pay</span><strong>{fmtUsd6(loan.owedUsd6)} USDC</strong></div>
      <div className="summary-line"><span>You get back</span><strong>{loan.collateral.map(x => `${x.qty} ${x.token}`).join(" + ")}</strong></div>
    </section>}
    {mode !== "close" && <p className={`band-line health-${band}`}>After this: <HealthPill h={band} /> {bps(view.ltv)} borrowed of value</p>}
    {mode === "withdraw" && band === "at_risk" && !view.bad && <p className="callout"><AlertTriangle size={14} /> This leaves little room: a {bps(dropToLiqBps(view.ltv, loan.liqLtvBps))} drop would sell your stock. Take back less to stay safer.</p>}
    {mode && mode !== "add" && mode !== "withdraw" && wallet != null && <p className="fineprint">You have {fmtUsd6(wallet.toString())} USDC on Solana.</p>}
    {short && <div className="callout">You need {fmtUsd6(view.need.toString())} USDC on Solana. <button className="link" onClick={() => navigate("/funds")}>Add funds</button></div>}
    {(err || (view.bad && (amt || qty))) && <p className="error" role="alert">{err ?? view.bad}</p>}
    <div className="dock">
      {phase ? <button className="button primary full lg" disabled><Spinner /> {phaseLabel(phase)}</button>
        : mode === "close" ? <ConfirmAction label="Repay and close" onConfirm={() => { if (!short) void go(); }} />
        : <button className="button primary full lg" disabled={!!view.bad || short} onClick={go}>{mode === "repay" && !view.bad ? `Pay ${fmtUsd6(view.pay.toString())}` : title}</button>}
    </div>
  </Sheet>;
}

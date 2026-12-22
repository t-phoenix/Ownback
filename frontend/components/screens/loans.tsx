"use client";

/** D49: borrow USDC against your stocks (Jupiter Lend, Kamino Lend). Lives inside Holdings: Borrow page, Loan page, and small cards. */
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, ExternalLink, HandCoins } from "lucide-react";
import { useApp } from "../app-context";
import { ConfirmAction, Monogram, Sheet, Spinner } from "../ui";
import { Empty, ErrorState, Skeleton, SkeletonList } from "../states";
import { api, type Loan, type LoanCollateral, type LoanHealth } from "../../lib/api";
import { useApi, refreshAll } from "../../lib/use-api";
import { assetName, toneFor } from "../../lib/assets";
import { fmtUsd6 } from "../../lib/money";
import { decimalToRaw, dollarsToUsd6, rawToDecimal, usd6ToDollarsInput } from "../../lib/amounts";
import {
  LTV_BUFFER_BPS, MAX_AT_ONCE, afterAdding, blendBps, bps, dropToLiqBps, healthBand, healthLabel, lenderOf, liqPriceUsd6, loanErrorCopy, loanTotals, lockedIn, ltvBps, maxDebtUsd6,
  monthlyInterestUsd6, partOf, phaseLabel, runLoanOp, usd6Of, valueOf, type LoanPhase,
} from "../../lib/loans";
import { FlowHead } from "./home";
import { HistoryRow } from "./lending";

const fmt = (u: string) => fmtUsd6(u);
const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`;
export const tokensOf = (l: Loan) => l.collateral.map(c => c.token).join(" + ") || "Loan";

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

export function Stack({ items }: { items: LoanCollateral[] }) {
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

/** Holdings: your open positions, or the way in when there are none. Nothing when loans are off. */
export function LoansSection() {
  const { navigate } = useApp();
  const l = useApi("loans", api.loans);
  if (!l.data?.enabled) return null;
  const { loans, down } = l.data;
  if (!loans.length) return <button className="card borrow-card" onClick={() => navigate("/loans")}>
    <span className="borrow-icon"><HandCoins size={18} /></span>
    <span className="row-main"><span className="row-title">{down?.length ? `${down.join(" and ")} isn't answering` : "Borrow without selling"}</span><span className="row-sub wrap">{down?.length ? "Your loans there are unchanged. Open Loans to try again." : "Lock stock you own and get USDC. See rates and what you could borrow."}</span></span>
    <ChevronRight size={16} className="row-chev" />
  </button>;
  const t = loanTotals(loans);
  return <section className="block" id="loans" aria-labelledby="loans-h">
    <div className="block-head"><h2 id="loans-h" className="h-section">Loans</h2><button className="link" onClick={() => navigate("/loans")}>See all <ChevronRight size={15} /></button></div>
    <div className="card list">
      <dl className="ln-stats four in-list"><div><dt>Locked stock</dt><dd>{fmtUsd6(t.collateral.toString())}</dd></div><div><dt>You owe</dt><dd>{fmtUsd6(t.owed.toString())}</dd></div><div><dt>Yours after debt</dt><dd>{fmtUsd6(t.net.toString())}</dd></div><div><dt>Can still borrow</dt><dd>{fmtUsd6(t.room.toString())}</dd></div></dl>
      {loans.map(x => <LoanCard key={x.loanId} loan={x} />)}
    </div>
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
      <button className="button secondary full" onClick={() => navigate(l.data!.loans.length > 1 ? "/loans" : `/loans/${worst.loanId}`)}>{l.data.loans.length > 1 ? "See loans" : "See loan"}</button>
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

/**
 * One or more stocks → USDC. Jupiter Lend takes one stock per loan; Kamino lets several back one loan together,
 * so with Kamino picked every stock it takes can be ticked. `loanId`: borrow more on an open loan, no new stock.
 */
export function Borrow({ assets, venue: startVenue, loanId }: { assets: string[]; venue?: string; loanId?: string }) {
  const { navigate, notify } = useApp();
  const m = useApi("loanstocks", api.loanStocks);
  const ln = useApi(loanId ? `loan:${loanId}` : null, () => api.loan(loanId!));
  const loan = ln.data && !ln.data.closed ? ln.data : undefined;
  const more = !!loanId;
  const stocks = m.data?.assets ?? [];
  // No stock named: start with the biggest one they can use.
  const first = stocks.find(s => s.assetId === (more ? loan?.collateral[0]?.assetId : assets[0])) ?? (more || assets.length ? undefined : stocks.find(s => usd6Of(s.freeValueUsd6) > 0n));

  const [venue, setVenue] = useState<string | undefined>(assets.length > 1 ? "kamino" : startVenue);
  const [on, setOn] = useState<string[] | null>(assets.length > 1 ? assets : null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [amt, setAmt] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [phase, setPhase] = useState<LoanPhase | null>(null);
  const [err, setErr] = useState<{ text: string; loan?: string } | null>(null);
  const [done, setDone] = useState<{ loanId: string; url?: string; usd6: string; tokens: string } | null>(null);

  const lenders = (first?.lenders ?? []).filter(x => !loan || x.venue === loan.venue);
  const lender = lenders.find(x => x.venue === venue) ?? lenders.find(x => x.recommended) ?? lenders[0];
  const kamino = lender?.venue === "kamino";
  // Kamino keeps one account per wallet: new stock joins the loan already there.
  const exId = !more && kamino ? lender?.loanId : undefined;
  const ex = useApi(exId ? `loan:${exId}` : null, () => api.loan(exId!));
  const existing = loan ?? (exId && ex.data && !ex.data.closed ? ex.data : undefined);
  const wait = more ? !loan : !!exId && !ex.data; // its debt and stock change every number below

  const pickable = kamino ? stocks.filter(s => lenderOf(s, "kamino") && (BigInt(s.freeRaw) > 0n || s === first)) : first ? [first] : [];
  const picked = more ? [] : pickable.filter(s => kamino && on ? on.includes(s.assetId) : s === first);
  const rows = picked.map(s => {
    const l = lenderOf(s, lender!.venue)!, free = BigInt(s.freeRaw), typed = qty[s.assetId];
    const raw = typed == null ? free : decimalToRaw(typed, s.decimals) ?? -1n;
    return { s, l, typed, raw, bad: raw <= 0n || raw > free, part: partOf(s, l, raw > 0n && raw <= free ? raw : 0n) };
  });
  const after = afterAdding(existing, rows.map(r => r.part));
  const available = usd6Of(lender?.availableUsd6), room = after.roomUsd6 < available ? after.roomUsd6 : available;
  const fee = more ? 0n : usd6Of(lender?.setupFeeUsd6);
  const minFirst = more ? 10_000n : (() => { const a = usd6Of(lender?.minBorrowUsd6), b = fee + 1_000_000n; return a > b ? a : b; })();
  const defAmt = ((room / 2n) / 10_000n) * 10_000n; // half the room: starts in Safe
  const debt = amt == null ? defAmt : BigInt(dollarsToUsd6(amt) ?? "-1");
  const owedAfter = after.owedUsd6 + (debt > 0n ? debt : 0n);
  const ltv = ltvBps(owedAfter, after.collateralUsd6), band = healthBand(ltv, after.liqLtvBps), drop = dropToLiqBps(ltv, after.liqLtvBps);
  // A single price to watch only exists when one stock backs the loan.
  const backing = new Map<string, bigint>((existing?.collateral ?? []).map(c => [c.assetId, BigInt(c.raw)]));
  for (const r of rows) backing.set(r.s.assetId, (backing.get(r.s.assetId) ?? 0n) + (r.bad ? 0n : r.raw));
  const only = backing.size === 1 && first ? liqPriceUsd6(owedAfter, [...backing.values()][0]!, first.decimals, after.liqLtvBps) : 0n;
  const tokens = more ? (loan ? tokensOf(loan) : "") : rows.map(r => r.s.token).join(" + ") || first?.token || "";
  const their = backing.size > 1 ? "stocks" : first?.token ?? "stock";
  const paused = rows.some(r => r.l.paused) || (more && !!lender?.paused);
  const stepsN = more || !kamino ? 1 : rows.length === 1 && existing?.collateral.some(c => c.assetId === rows[0]!.s.assetId) ? 1 : rows.length + 1;
  const receive = debt - fee;

  useEffect(() => { setOk(false); }, [band]);
  const wrong = rows.find(r => r.bad);
  const bad = !lender || wait ? "Still loading. Try again in a second."
    : !more && !rows.length ? "Pick at least one stock."
    : rows.length > MAX_AT_ONCE ? `Pick up to ${MAX_AT_ONCE} at once. You can add more stock after.`
    : wrong && BigInt(wrong.s.freeRaw) === 0n ? `You need some ${wrong.s.token} in your wallet to borrow against.`
    : wrong ? `Enter up to ${wrong.s.freeQty} ${wrong.s.token}.`
    : debt < 0n ? "Enter dollars and cents."
    : debt > room ? `The most you can borrow is ${fmtUsd6(room.toString())}.`
    : room < minFirst ? `This isn't enough stock: the smallest loan here is ${fmtUsd6(minFirst.toString())}.`
    : debt < minFirst ? `Borrow at least ${fmtUsd6(minFirst.toString())}.`
    : null;
  const busy = !!phase;

  const pickLender = (v: string) => { setVenue(v); setAmt(null); setErr(null); };
  const toggle = (id: string) => { const now = rows.map(r => r.s.assetId); setOn(now.includes(id) ? now.filter(x => x !== id) : [...now, id]); setAmt(null); setErr(null); };
  const go = async () => {
    if (bad || busy || !lender) return;
    setErr(null);
    try {
      const list = rows.map(r => ({ assetId: r.s.assetId, ...(r.typed != null ? { colQty: rawToDecimal(r.raw, r.s.decimals) } : {}) }));
      const r = await runLoanOp(more
        ? { kind: "borrow", loanId: loan!.loanId, usd6: debt.toString() }
        : { kind: "open", venue: lender.venue, ...(list.length > 1 ? { assets: list } : list[0]), usd6: debt.toString(), ...(fee > 0n ? { maxFeeUsd6: fee.toString() } : {}) }, setPhase);
      notify("Borrowed");
      setDone({ loanId: r.loanId, url: r.explorerUrl, usd6: receive.toString(), tokens });
    } catch (e) { setErr({ text: loanErrorCopy(e, fmt), loan: lockedIn(e) }); }
    finally { setPhase(null); refreshAll(); }
  };

  const back = loanId ? `/loans/${loanId}` : "/loans";
  if (done) return <div className="page flow narrow">
    <div className="center celebrate">
      <span className="borrow-done"><HandCoins size={34} /></span>
      <p className="kicker">USDC is in your Solana wallet</p>
      <h1 className="h-hero">You got {fmtUsd6(done.usd6)}</h1>
      <p className="sub">Your {done.tokens} {done.tokens.includes("+") ? "stay" : "stays"} yours, locked in the loan until you repay.</p>
      {done.url && <a className="button secondary" href={done.url} target="_blank" rel="noreferrer"><ExternalLink size={16} /> View on Solscan</a>}
    </div>
    <div className="dock"><button className="button primary full lg" onClick={() => navigate(`/loans/${done.loanId}`)}>See your loan</button></div>
  </div>;

  return <div className="page flow narrow">
    <FlowHead title={more ? "Borrow more" : "Borrow USDC"} kicker={more ? tokens : undefined} back={back} />
    <ErrorState error={m.error ?? ln.error ?? ex.error} onRetry={() => { m.reload(); ln.reload(); ex.reload(); }} />
    {(m.loading && !m.data || more && ln.loading && !ln.data) && <SkeletonList rows={3} />}
    {more && ln.data?.closed && <Empty title="This loan is closed" body="You repaid it and took your stock back." />}
    {m.data && !more && !first && <Empty title={assets.length ? "No lender for this stock yet" : "No stock to borrow against yet"} body={assets.length ? "Jupiter Lend and Kamino don't take it as collateral right now." : "Buy a stock a lender takes, like NVIDIA or the S&P 500, and you can borrow USDC against it."}>
      <button className="button primary" onClick={() => navigate("/loans")}>See which stocks work</button></Empty>}
    {first && lender && !(more && !loan) && <>
      {!more && <>
        <p className="lede left">Borrow USDC and keep your stock. It&apos;s locked as collateral until you repay. If its price falls too far, the lender sells some of it.</p>
        <div className="card list lender-pick" role="radiogroup" aria-label="Lender">
          {lenders.map(x => <button key={x.venue} role="radio" aria-checked={x === lender} className={`row ${x === lender ? "on" : ""}`} disabled={busy} onClick={() => pickLender(x.venue)}>
            <span className="row-main"><span className="row-title">{x.label} {x.recommended && lenders.length > 1 && <span className="state-chip good">Lowest rate</span>}{x.paused && <span className="state-chip fill">Paused</span>}</span>
              <span className="row-sub wrap">{bps(x.rateBps)} APR · {x.venue === "kamino" ? "several stocks can back one loan" : `one stock per loan, up to ${bps(x.maxLtvBps)}`}{x.loanId && x.venue === "kamino" ? " · joins your open loan" : ""}</span></span>
            <span className={`radio ${x === lender ? "on" : ""}`} aria-hidden="true" />
          </button>)}
        </div>

        <div className="block-head ln-lock-h"><h2 className="h-section">Stock to lock</h2><span className="sub">{fmtUsd6(rows.reduce((t, r) => t + r.part.valueUsd6, 0n).toString())}</span></div>
        <div className="card list">{pickable.map(s => {
          const l = lenderOf(s, lender.venue)!, row = rows.find(r => r.s === s), name = assetName(s.assetId, s.name);
          return <div key={s.assetId} className={`ln-pick ${row ? "on" : ""}`}>
            <label className="row">
              {pickable.length > 1 && <input type="checkbox" className="tick" checked={!!row} disabled={busy || !row && l.paused} onChange={() => toggle(s.assetId)} aria-label={`Use ${name}`} />}
              <Monogram name={name} icon={s.icon} tone={toneFor(s.assetId)} size={36} />
              <span className="row-main"><span className="row-title">{name}</span><span className="row-sub wrap">{s.freeQty} {s.token} free · up to {bps(l.maxLtvBps)} · sold at {bps(l.liqLtvBps)}{l.paused ? " · paused" : ""}</span></span>
              <span className="row-end"><span className="row-value">{fmtUsd6((row ? row.part : partOf(s, l)).valueUsd6.toString())}</span></span>
            </label>
            {row && <div className="ln-qty">
              <input inputMode="decimal" aria-label={`${s.token} to lock`} value={row.typed ?? s.freeQty} disabled={busy} onChange={e => { setQty({ ...qty, [s.assetId]: e.target.value }); setAmt(null); }} />
              <span className="sub">{s.token}</span>
              <button type="button" className="chip sm" disabled={busy} onClick={() => { const { [s.assetId]: _, ...rest } = qty; setQty(rest); setAmt(null); }}>All</button>
            </div>}
          </div>;
        })}</div>
        {kamino && pickable.length > 1 && <p className="fineprint">Tick more stocks to borrow more, or to keep the loan safer: one falling price matters less.</p>}
        {existing && <p className="fineprint">Your Kamino loan already holds {existing.collateral.map(c => `${c.qty} ${c.token}`).join(" + ")} and owes {fmtUsd6(existing.owedUsd6)}. The numbers below are for the whole loan.</p>}
      </>}

      <section className="card amount-card" style={{ marginTop: 16 }}>
        <label className="field" htmlFor="debt">Borrow (USDC)
          <input id="debt" inputMode="decimal" value={amt ?? usd6ToDollarsInput(defAmt.toString())} disabled={busy || room <= 0n} onChange={e => setAmt(e.target.value)} />
        </label>
        <input className="range" type="range" min={0} max={Number(room / 10_000n)} step={1} value={Number((debt > 0n ? (debt > room ? room : debt) : 0n) / 10_000n)} disabled={busy || room <= 0n}
          aria-label="Borrow amount" style={{ ["--p" as string]: `${room > 0n ? Number((debt > 0n ? (debt > room ? room : debt) : 0n) * 100n / room) : 0}%` }}
          onChange={e => setAmt(usd6ToDollarsInput((BigInt(e.target.value) * 10_000n).toString()))} />
        <div className="range-ends"><span>$0</span><span>Max {fmtUsd6(room.toString())}</span></div>
        <LtvMeter ltv={ltv} max={after.maxLtvBps} liq={after.liqLtvBps} />
        <p className={`band-line health-${band}`}><HealthPill h={band} /> {band === "safe" ? "Plenty of room if prices dip." : band === "watch" ? "A normal dip could put this at risk." : "A small drop could sell your stock."}</p>
      </section>

      <section className="card summary">
        <div className="summary-line"><span>{only > 0n ? `Sold if ${first.token} falls to` : "Sold if your stocks fall together"}</span><strong className={band === "at_risk" ? "neg" : ""}>{only > 0n ? `${fmtUsd6(only.toString())} (−${bps(drop)})` : `−${bps(drop)}`}</strong></div>
        <div className="summary-line"><span>Interest at {bps(lender.rateBps)}</span><strong>~{fmtUsd6(monthlyInterestUsd6(debt > 0n ? debt : 0n, lender.rateBps).toString())} a month</strong></div>
        {after.owedUsd6 > 0n && <div className="summary-line"><span>You will owe in total</span><strong>{fmtUsd6(owedAfter.toString())}</strong></div>}
        {fee > 0n && <div className="summary-line"><span>Account setup (once)</span><strong>{fmtUsd6(fee.toString())}</strong></div>}
        <div className="summary-line"><span>Solana fees</span><strong>Paid by Ownback</strong></div>
        <div className="summary-line"><span>You get</span><strong className="pos">{fmtUsd6((receive > 0n ? receive : 0n).toString())} USDC</strong></div>
        <p className="sub">Into your Solana wallet. Repay from Solana USDC any time; interest adds up every second.</p>
      </section>

      {paused && <p className="callout"><AlertTriangle size={14} /> {lender.label} has paused borrowing for {tokens} while the US market opens or closes, or over the weekend when prices don&apos;t move. Try again in a few minutes.</p>}
      {band === "at_risk" && !bad && <label className="risk-ack"><input type="checkbox" className="tick" checked={ok} onChange={e => setOk(e.target.checked)} /> <span>I understand my {their} {backing.size > 1 ? "are" : "is"} sold if {backing.size > 1 ? "they fall" : "it falls"} {bps(drop)}.</span></label>}
      {(err || (bad && (amt != null || Object.keys(qty).length > 0 || on || room < minFirst))) && <p className="error" role="alert">{err?.text ?? bad} {err?.loan && <button className="link" onClick={() => navigate(`/loans/${err.loan}`)}>Open the loan</button>}</p>}
      <div className="dock">
        {busy ? <button className="button primary full lg" disabled><Spinner /> {phaseLabel(phase)}</button>
          : <ConfirmAction label={`Borrow ${fmtUsd6((debt > 0n ? debt : 0n).toString())}`} onConfirm={() => { if (!bad && !paused && (band !== "at_risk" || ok)) void go(); else setErr({ text: bad ?? (paused ? "Borrowing is paused for a few minutes." : "Tick the box to confirm you understand the risk.") }); }} />}
        <p className="fineprint center">{stepsN > 1 ? `You sign ${stepsN} times: ${rows.length > 1 ? "once per stock" : "to lock the stock"}, then to borrow. ` : ""}Loans are with {lender.label}, not Ownback.</p>
      </div>
    </>}
  </div>;
}

/* ───────── Loan page ───────── */

const MODES = ["repay", "add", "withdraw", "close"] as const;
type Mode = (typeof MODES)[number];

export function LoanPage({ loanId, start }: { loanId: string; start?: string }) {
  const { navigate } = useApp();
  const l = useApi(`loan:${loanId}`, () => api.loan(loanId));
  const [mode, setMode] = useState<Mode | null>(MODES.find(x => x === start) ?? null);
  const d = l.data;
  const loan = d && !d.closed ? d : undefined;
  const single = loan?.collateral.length === 1 ? loan.collateral[0] : undefined;
  return <div className="page flow wide">
    <FlowHead title={loan ? `${tokensOf(loan)} loan` : "Loan"} kicker={loan?.venueLabel} back="/loans" />
    <ErrorState error={l.error} onRetry={l.reload} />
    {l.loading && !d && <Skeleton h={160} />}
    {d?.closed && <><Empty title="This loan is closed" body="Nothing is owed and no stock is locked."><button className="button secondary" onClick={() => navigate("/loans")}>All loans</button></Empty>
      {d.history.length > 0 && <section className="block"><div className="block-head"><h2 className="h-section">History</h2></div><div className="card list">{d.history.map(h => <HistoryRow key={h.id} h={h} />)}</div></section>}</>}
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
          <button className="button secondary" disabled={usd6Of(loan.borrowRoomUsd6) < 10_000n} onClick={() => navigate(`/borrow?loan=${loan.loanId}`)}>Borrow more</button>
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
            <span className="row-main"><span className="row-title">{assetName(c.assetId, c.name)}</span><span className="row-sub">{c.qty} {c.token} · {fmtUsd6(c.priceUsd6)} each · counts up to {bps(c.maxLtvBps)}</span></span>
            <span className="row-end"><span className="row-value">{fmtUsd6(c.valueUsd6)}</span></span>
            <ChevronRight size={16} className="row-chev" />
          </button>)}</div>
        </section>
      </div>
      <div>
        <section className="block" aria-labelledby="hist-h">
          <div className="block-head"><h2 id="hist-h" className="h-section">History</h2></div>
          {!loan.history.length ? <p className="sub">{loan.openedAt ? "Steps show here once they confirm." : `This loan was opened on ${loan.venueLabel}'s own site. What you do here shows from now on.`}</p> : <div className="card list">{loan.history.map(h => <HistoryRow key={h.id} h={h} />)}</div>}
        </section>
        <p className="fineprint">Your loan is with {loan.venueLabel}, not Ownback.{loan.account && loan.explorerUrl ? <> Account <a href={loan.explorerUrl} target="_blank" rel="noreferrer">{short(loan.account)} <ExternalLink size={12} /></a>.</> : null} Rates change with demand. xStock prices pause on weekends and US holidays.</p>
      </div>
    </div>}
    {loan && <LoanSheet loan={loan} usdcFree={d?.usdcFreeUsd6 ?? null} mode={mode} onClose={() => setMode(null)} onDone={closed => { setMode(null); refreshAll(); if (closed) navigate("/loans"); else l.reload(); }} />}
  </div>;
}

function LoanSheet({ loan, usdcFree, mode, onClose, onDone }: { loan: Loan; usdcFree: string | null; mode: Mode | null; onClose: () => void; onDone: (closed: boolean) => void }) {
  const { navigate, notify } = useApp();
  const [all, setAll] = useState(true);
  const [amt, setAmt] = useState("");
  const [asset, setAsset] = useState("");
  const [qty, setQty] = useState("");
  const [phase, setPhase] = useState<LoanPhase | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // Add: on Kamino any stock it takes can join; a Jupiter loan holds one. Take back: what is in the loan.
  const mk = useApi(mode === "add" ? "loanstocks" : null, api.loanStocks);
  const addable = (mk.data?.assets ?? []).filter(s => lenderOf(s, loan.venue) && (loan.collateral.some(x => x.assetId === s.assetId) || loan.venue === "kamino" && BigInt(s.freeRaw) > 0n));
  const options: { assetId: string; token: string }[] = mode === "add" && addable.length ? addable : loan.collateral;
  const picked = options.find(x => x.assetId === asset) ?? (mode === "add" ? addable.find(s => BigInt(s.freeRaw) > 0n) : undefined) ?? options[0];
  const adding = mode === "add" ? addable.find(s => s.assetId === picked?.assetId) : undefined;
  const held = loan.collateral.find(x => x.assetId === picked?.assetId);
  const c = adding ?? held;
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
    const cap = mode === "add" ? BigInt(adding?.freeRaw ?? "0") : BigInt(held?.withdrawableRaw ?? "0");
    const raw = qty === "" ? cap : decimalToRaw(qty, decimals) ?? -1n;
    const delta = valueOf(raw > 0n ? raw : 0n, decimals, price);
    const ltv = ltvBps(owed, mode === "add" ? col + delta : col - delta);
    return { raw, cap, ltv, pay: 0n, need: 0n, bad: raw <= 0n ? (cap === 0n ? (mode === "add" ? `No free ${c?.token} in your wallet.` : "Repay some first to free up stock.") : "Enter an amount.") : raw > cap ? `Up to ${rawToDecimal(cap, decimals)} ${c?.token}.` : null };
  }, [mode, all, amt, qty, owed, col, adding, held, c, decimals, price]);
  const short = wallet != null && view.need > wallet;

  const go = async () => {
    if (!mode || view.bad || short) return;
    setErr(null);
    try {
      const base = { loanId: loan.loanId };
      const body = mode === "repay" ? { ...base, kind: "repay" as const, ...(all ? { all: true } : { usd6: view.pay.toString() }) }
        : mode === "close" ? { ...base, kind: "close" as const }
        : { ...base, kind: mode, venue: loan.venue, assetId: c!.assetId, ...(qty === "" ? (mode === "withdraw" ? { all: view.cap === BigInt(held!.raw) } : {}) : { colQty: rawToDecimal(view.raw!, decimals) }) };
      await runLoanOp(body, setPhase);
      notify(mode === "repay" ? "Repaid" : mode === "close" ? "Loan closed" : mode === "add" ? "Stock added" : "Stock is back in your wallet");
      onDone(mode === "close");
    } catch (e) { setErr(loanErrorCopy(e, fmt)); if (lockedIn(e)) refreshAll(); }
    finally { setPhase(null); }
  };

  const title = mode === "repay" ? "Repay" : mode === "add" ? "Add stock" : mode === "withdraw" ? "Take stock back" : "Close loan";
  // Moving one stock in or out shifts the whole loan's sell-off point.
  const moved = mode === "add" || mode === "withdraw" ? valueOf(view.raw && view.raw > 0n ? view.raw : 0n, decimals, price) * (mode === "add" ? 1n : -1n) : 0n;
  const terms = adding ? lenderOf(adding, loan.venue) : held;
  const liqAfter = moved !== 0n && terms && col + moved > 0n ? blendBps([{ valueUsd6: col, bps: loan.liqLtvBps }, { valueUsd6: moved, bps: terms.liqLtvBps }]) : loan.liqLtvBps;
  const band = healthBand(view.ltv, liqAfter);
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
      {options.length > 1 && <div className="chip-row">{options.map(x => <button key={x.assetId} className={`chip sm ${x.assetId === c?.assetId ? "on" : ""}`} onClick={() => { setAsset(x.assetId); setQty(""); }}>{x.token}</button>)}</div>}
      <label className="field" htmlFor="col-amt" style={{ marginTop: 12 }}>{c?.token} {mode === "add" ? "to add" : "to take back"}
        <div className="btn-row" style={{ marginTop: 0 }}>
          <input id="col-amt" inputMode="decimal" value={qty} placeholder={rawToDecimal(view.cap ?? 0n, decimals)} onChange={e => setQty(e.target.value)} />
          <button type="button" className="chip" onClick={() => setQty("")}>Max</button>
        </div>
      </label>
      <p className="fineprint">{mode === "add" ? `${adding?.freeQty ?? "…"} ${c?.token ?? ""} free in your wallet.${loan.venue === "jupiter" ? " A Jupiter loan holds one stock." : ""}` : `Up to ${rawToDecimal(view.cap ?? 0n, decimals)} ${c?.token} keeps the loan within its limit.`}</p>
    </>}
    {mode === "close" && <section className="card summary" style={{ marginTop: 0 }}>
      <div className="summary-line"><span>You pay</span><strong>{fmtUsd6(loan.owedUsd6)} USDC</strong></div>
      <div className="summary-line"><span>You get back</span><strong>{loan.collateral.map(x => `${x.qty} ${x.token}`).join(" + ")}</strong></div>
    </section>}
    {mode !== "close" && <p className={`band-line health-${band}`}>After this: <HealthPill h={band} /> {bps(view.ltv)} borrowed of value</p>}
    {mode === "withdraw" && band === "at_risk" && !view.bad && <p className="callout"><AlertTriangle size={14} /> This leaves little room: a {bps(dropToLiqBps(view.ltv, liqAfter))} drop would sell your stock. Take back less to stay safer.</p>}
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

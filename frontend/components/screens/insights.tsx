"use client";

/** Where the money went: read invoices and purchases added by hand, each order once. Every number here is plain arithmetic; the AI only writes the optional note. */
import { useState, type CSSProperties, type ReactNode } from "react";
import { CalendarClock, ChevronRight, Download, ReceiptText, RotateCcw, ScanText, Sparkles, Undo2, WalletCards, type LucideIcon } from "lucide-react";
import { Spinner } from "../ui";
import { useApp } from "../app-context";
import { ProductIcon } from "../color-icon";
import { Empty, ErrorState, Skeleton } from "../states";
import { api, ApiError, type AiScope, type Insights as Data, type InvoiceRow } from "../../lib/api";
import { refreshAll, useApi } from "../../lib/use-api";
import { errorCopy } from "../../lib/copy";
import { fmtUsd6 } from "../../lib/money";
import { csvOf, plainUsd, rangeOf, type Period } from "../../lib/periods";
import { AiSheet } from "./credit";
import { CategoryTile, ShopIcon } from "./invoice-icons";
import { categoryName, GmailLine, shortDay, SpendTabs } from "./gmail";

const PERIODS: [Period, string][] = [["month", "This month"], ["last", "Last month"], ["quarter", "3 months"], ["year", "This year"], ["all", "All"]];

export function Insights() {
  const { navigate, notify } = useApp();
  const [p, setP] = useState<Period | null>("quarter");
  const [range, setRange] = useState(() => rangeOf("quarter"));
  const [ask, setAsk] = useState<AiScope | null>(null);
  const [saving, setSaving] = useState(false);
  const ok = !!range.from && !!range.to && range.from <= range.to;
  const res = useApi(ok ? `gmail:insights:${range.from}:${range.to}` : null, () => api.insights(range.from, range.to));
  const d = ok ? res.data : undefined;
  const save = async () => {
    setSaving(true);
    try {
      const rows: InvoiceRow[] = [];
      for (let before: string | undefined; ;) { const r = await api.invoices({ state: "read", ...range, limit: 500, before }); rows.push(...r.items); if (!r.nextBefore) break; before = r.nextBefore; }
      const csv = csvOf([["Date", "Shop", "Type", "Category", "Items", "Amount", "Currency", "USD", "Same order as another"], ...rows.map(i => [i.date?.slice(0, 10), i.shop, i.docType ?? "", i.category, i.summary, i.local?.amount, i.local?.currency, i.amountUsd6 && plainUsd(i.amountUsd6), i.duplicateOf ? "yes" : ""])]);
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv" })); a.download = `ownback-${range.from}-to-${range.to}.csv`; a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); }
    setSaving(false);
  };
  return <div className="page">
    <header className="page-head"><div><p className="kicker">Where your money went</p><h1 className="h-page">Spending</h1></div></header>
    <SpendTabs on="/insights" />
    <div className="gm-when"><div className="chips h-scroll" role="group" aria-label="Period">{PERIODS.map(([id, label]) => <button key={id} className={`chip ${p === id ? "on" : ""}`} aria-pressed={p === id} onClick={() => { setP(id); setRange(rangeOf(id)); }}>{label}</button>)}</div>
    <div className="gm-two gm-dates"><label className="field">From<input type="date" value={range.from} max={range.to} onChange={e => { setP(null); setRange(r => ({ ...r, from: e.target.value })); }} /></label><label className="field">To<input type="date" value={range.to} min={range.from} onChange={e => { setP(null); setRange(r => ({ ...r, to: e.target.value })); }} /></label></div></div>
    <ErrorState error={ok ? res.error : null} onRetry={res.reload} />
    {ok && !d && !res.error && <Loading />}
    {d && <>
      {(d.toCheck > 0 || d.unread > 0) && <button className="card row gm-gap" onClick={() => navigate("/invoices")}><span className="mini-icon warn"><ScanText size={20} /></span><span className="row-main"><span className="row-title">Not counted yet</span><span className="row-sub wrap">{[d.unread && `${d.unread} not read`, d.toCheck && `${d.toCheck} to check`].filter(Boolean).join(" · ")}</span></span><ChevronRight size={18} className="soft" /></button>}
      {!d.purchases && d.refundsUsd6 === "0" ? <><Empty title="Nothing bought in this period" body="Pick another period, or add what’s missing."><button className="button primary" onClick={() => navigate("/add")}>Add a purchase</button></Empty><GmailLine /></> : <>
        <Spend d={d} />
        <div className="gm-cols">
          <Ranked title="Categories" rows={d.categories.map(c => ({ ...c, name: categoryName(c.name), icon: <CategoryTile name={c.name} /> }))} />
          <Ranked title="Shops" rows={d.shops.map(s => ({ ...s, name: s.name || "Shop not given", icon: <ShopIcon face={{ ...s, shop: s.name }} size={28} /> }))} />
          <Dates title="Renewing soon" Icon={CalendarClock} rows={d.renewals} /><Dates title="Still to pay" Icon={WalletCards} rows={d.due} /><Dates title="Can still be returned" Icon={RotateCcw} rows={d.returns} />
          {!!d.products.length && <section className="block"><p className="micro">Bought most often</p><div className="card list">{d.products.map(x => <div key={x.name} className="row"><ProductIcon item={x.name} size={34} /><span className="row-main"><span className="row-title">{x.name}</span></span><span className="row-end"><span className="row-value">{x.orders} order{x.orders === 1 ? "" : "s"}</span>{x.qty > x.orders && <span className="row-sub">{x.qty} in total</span>}</span></div>)}</div></section>}
        </div>
        {d.copies > 0 && <p className="fineprint">{d.copies} {d.copies === 1 ? "purchase was" : "purchases were"} added twice, so {d.copies === 1 ? "it counts" : "each counts"} once here. See them under Purchases.</p>}
        <section className="block"><p className="micro">In words</p><div className="card gm-pad">
          {d.note ? <><p>{d.note.summary}</p>{!!d.note.points.length && <ul className="gm-points">{d.note.points.map((x, i) => <li key={i}>{x}</li>)}</ul>}<p className="fineprint">Written by AI from the totals above on {shortDay(d.note.at)}. Not financial advice.</p></>
            : <p className="sub">Get a short summary of this period. Only the totals are sent to the AI, never your emails.</p>}
          <button className="button secondary full" onClick={() => setAsk({ kind: "explain", ...range })}><Sparkles size={17} /> {d.note ? "Write it again" : "Explain this period"}</button>
        </div></section>
        <button className="button quiet full gm-gap" disabled={saving} onClick={save}>{saving ? <Spinner /> : <Download size={17} />} {saving ? "Preparing…" : "Download as a spreadsheet (CSV)"}</button>
      </>}
    </>}
    <AiSheet scope={ask} title="Explain this period" onClose={() => { setAsk(null); refreshAll(); }} />
  </div>;
}

const label = (on: string, step: Data["step"]) => { const t = new Date(`${on.slice(0, 10)}T00:00:00`); return step === "month" ? t.toLocaleDateString([], { month: "short", year: "2-digit" }) : t.toLocaleDateString([], { day: "numeric", month: "short" }); };

/** One series, so one colour and no legend. Hover, touch or arrow keys read a bar; the table has every number. */
function Spend({ d }: { d: Data }) {
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const s = d.series, max = s.reduce((m, x) => (BigInt(x.usd6) > m ? BigInt(x.usd6) : m), 1n);
  const now = BigInt(d.spentUsd6), was = BigInt(d.previousUsd6), diff = now - was;
  const cur = at === null ? null : s[at], stepName = d.step === "week" ? "Week of " : "";
  return <section className="card gm-pad gm-gap">
    <p className="micro">Spent, after refunds</p>
    <p className="gm-big">{fmtUsd6(d.spentUsd6)}</p>
    <p className="sub">{was > 0n ? diff === 0n ? "Same as the period before" : `${fmtUsd6(diff < 0n ? -diff : diff)} ${diff < 0n ? "less" : "more"} than ${shortDay(d.previousFrom)} to ${shortDay(d.previousTo)}` : "Nothing to compare with before this"}</p>
    <div className="gm-chart-head"><span className="sub" aria-live="polite">{cur ? <><b>{fmtUsd6(cur.usd6)}</b> · {stepName}{label(cur.on, d.step)}</> : `Per ${d.step}, up to ${fmtUsd6(max)}`}</span>
      <div className="seg"><button className={table ? "" : "on"} aria-pressed={!table} onClick={() => setTable(false)}>Chart</button><button className={table ? "on" : ""} aria-pressed={table} onClick={() => setTable(true)}>Table</button></div></div>
    {table ? <div className="gm-table"><table><thead><tr><th scope="col">{categoryName(d.step)}</th><th scope="col">Spent</th></tr></thead><tbody>{s.map(x => <tr key={x.on}><td>{label(x.on, d.step)}</td><td>{fmtUsd6(x.usd6)}</td></tr>)}</tbody></table></div>
      : <><div className="gm-bars" data-noswipe tabIndex={0} role="img" aria-label={`Spending per ${d.step}. Use the arrow keys, or open the table.`} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          onKeyDown={e => { const m = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!m) return; e.preventDefault(); setAt(a => Math.min(s.length - 1, Math.max(0, a === null ? (m > 0 ? 0 : s.length - 1) : a + m))); }}>
          {s.map((x, i) => { const v = BigInt(x.usd6); return <span key={x.on} className={`gm-col ${at === i ? "on" : ""}`} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}><i style={{ "--h": `${v > 0n ? Math.max(1, Number((v * 1000n) / max) / 10) : 0}%` } as CSSProperties} /></span>; })}
        </div>
        <div className="gm-axis" aria-hidden="true"><span>{s[0] && label(s[0].on, d.step)}</span>{s.length > 2 && <span>{label(s[s.length - 1].on, d.step)}</span>}</div></>}
    <dl className="gm-stats"><div><dt><ReceiptText size={14} /> Purchases</dt><dd>{d.purchases}</dd></div><div><dt><Undo2 size={14} /> Refunds</dt><dd>{fmtUsd6(d.refundsUsd6)}</dd></div>{d.taxUsd6 !== "0" && <div><dt>Tax included</dt><dd>{fmtUsd6(d.taxUsd6)}</dd></div>}</dl>
  </section>;
}

/** The shape of what's coming, so nothing jumps when it lands. */
function Loading() {
  return <div aria-busy="true" aria-label="Loading"><div className="card gm-pad gm-gap"><Skeleton h={12} r={6} /><div className="gm-ghost">{[38, 62, 45, 80, 55, 92, 70, 48, 66, 58].map((h, i) => <span key={i} className="skeleton" style={{ height: `${h}%` }} />)}</div></div>
    <div className="gm-cols"><Skeleton h={220} mt={28} /><Skeleton h={220} mt={28} /></div></div>;
}

function Ranked({ title, rows }: { title: string; rows: { name: string; usd6: string; count: number; icon: ReactNode }[] }) {
  if (!rows.length) return null;
  const max = rows.reduce((m, r) => (BigInt(r.usd6) > m ? BigInt(r.usd6) : m), 1n);
  return <section className="block"><p className="micro">{title}</p><div className="card gm-pad gm-ranked">{rows.map(r => { const v = BigInt(r.usd6); return <div key={r.name}>{r.icon}
    <span className="gm-rank-name">{r.name}<small> {r.count} {r.count === 1 ? "order" : "orders"}</small></span><span className="gm-rank-val">{fmtUsd6(r.usd6)}</span>
    <span className="gm-rank-bar" aria-hidden="true"><i style={{ width: `${v > 0n ? Math.max(1, Number((v * 1000n) / max) / 10) : 0}%` }} /></span>
  </div>; })}</div></section>;
}
function Dates({ title, Icon, rows }: { title: string; Icon: LucideIcon; rows: Data["renewals"] }) {
  const { navigate } = useApp();
  if (!rows.length) return null;
  return <section className="block"><p className="micro">{title}</p><div className="card list">{rows.map(r => <button key={r.id} className="row" onClick={() => navigate(`/invoices/${encodeURIComponent(r.id)}`)}><ShopIcon face={r} size={34} /><span className="row-main"><span className="row-title">{r.shop || "Shop not given"}</span><span className="row-sub"><Icon size={13} /> {shortDay(r.on)}</span></span>{r.usd6 && <span className="row-value">{fmtUsd6(r.usd6)}</span>}</button>)}</div></section>;
}

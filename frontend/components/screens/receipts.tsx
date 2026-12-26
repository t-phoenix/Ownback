"use client";

import { HeaderActions } from "../header-actions";
import { fullWhen, SpendTabs } from "./gmail";
import { useState } from "react";
import { ChevronRight, Search, X } from "lucide-react";
import { useApp } from "../app-context";
import { ColorIcon } from "../color-icon";
import { Empty, ErrorState, SkeletonList } from "../states";
import { api, ApiError, type ReceiptRow as Row } from "../../lib/api";
import { refreshAll, useApi } from "../../lib/use-api";
import { errorCopy } from "../../lib/copy";
import { fmtLocal, fmtUsd6 } from "../../lib/money";
import { ShopIcon } from "./invoice-icons";

const stateLabel = (r: Row) => ({ bought: `${fmtUsd6(r.investUsd6)} bought`, in_jar: `${fmtUsd6(r.investUsd6)} in jars`, needs_review: "Needs review", to_confirm: "Not in jars yet", skipped: "Skipped", fallback: "Fallback" })[r.status];
const waits = (r: Row) => r.status === "to_confirm" || r.status === "needs_review";

export function ReceiptRow({ r }: { r: Row }) {
  const { navigate } = useApp();
  // Old rows say "Receipt" when no shop was read.
  const shop = /^receipts?$/i.test(r.shop?.trim() ?? "") ? "" : r.shop, more = (r.items ?? 1) - 1;
  return <button className={`row receipt-row ${r.status === "needs_review" ? "needs" : ""}`} onClick={() => navigate(`/add/${r.id}`)}>
    <ShopIcon face={{ ...r, shop }} item={r.item} size={44} />
    <span className="row-main"><span className="row-title">{r.item || shop || "Purchase"}{more > 0 && <span className="more"> +{more} more</span>}</span><span className="row-sub">{[shop, fullWhen(undefined, r.date)].filter(Boolean).join(" · ")}</span></span>
    <span className="row-end"><span className="row-value">{r.local.amount !== "0" ? fmtLocal(r.local.amount, r.local.currency) : fmtUsd6(r.amountUsd6)}</span><span className={`row-sub ${waits(r) ? "warn-text" : ""}`}>{stateLabel(r)}</span></span>
  </button>;
}

/** The same order added twice counts once. The user decides: remove it, or say it really was two purchases. */
function CopyBar({ r }: { r: Row }) {
  const { notify } = useApp();
  const [busy, setBusy] = useState(false);
  const go = async (f: () => Promise<void>, said: string) => { setBusy(true); try { await f(); refreshAll(); notify(said); } catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); setBusy(false); } };
  return <div className="copy-bar"><span>{r.copyOfInvoice ? "Also in From Gmail, so it counts once" : "Looks like a copy, so it counts once"}</span>
    {!r.copyOfInvoice && <button className="button quiet sm" disabled={busy} onClick={() => go(() => api.receiptDelete(r.id), "Copy removed")}>Remove</button>}
    <button className="button quiet sm" disabled={busy} onClick={() => go(() => api.receiptKeep(r.id), "Kept as two purchases")}>Two purchases</button></div>;
}

function monthLabel(m: string) {
  const d = new Date(`${m}-01T00:00:00`);
  return Number.isNaN(d.getTime()) ? "Earlier" : d.toLocaleDateString([], { month: "long", year: "numeric" });
}

const FILTERS = [["all", "All"], ["waiting", "Waiting for you"], ["in_jars", "In jars"]] as const;
export function Receipts() {
  const { navigate } = useApp();
  const [f, setF] = useState<(typeof FILTERS)[number][0]>("all");
  const [q, setQ] = useState("");
  const data = useApi("receipts:all", () => api.receipts("all"));
  const all = data.data?.groups ?? [], waiting = all.flatMap(g => g.rows).filter(waits).length, stats = data.data?.stats;
  const groups = all.map(g => ({ ...g, rows: g.rows.filter(r => (f === "all" || (f === "waiting" ? waits(r) : r.status === "in_jar")) && `${r.item} ${r.shop}`.toLowerCase().includes(q.trim().toLowerCase())) })).filter(g => g.rows.length);

  return <div className="page">
    <header className="page-head"><div><p className="kicker">Everything you bought</p><h1 className="h-page">Purchases</h1></div><HeaderActions items={["funds", "activity"]} /></header>
    <SpendTabs on="/receipts" />
    {!!stats?.count && <dl className="card stat-row"><div><dt>Purchases</dt><dd>{stats.count.toLocaleString()}</dd></div><div><dt>Spent</dt><dd>{fmtUsd6(stats.spentUsd6)}</dd></div><div><dt>Put in jars</dt><dd>{fmtUsd6(stats.putToWorkUsd6)}</dd></div></dl>}
    {waiting > 0 && <button className="card row gm-line gm-gap" onClick={() => navigate("/receipts/review")}><ColorIcon name="jars" size={44} /><span className="row-main"><span className="row-title">{waiting} waiting for your OK</span><span className="row-sub wrap">Review them together and fill your jars once.</span></span><ChevronRight size={18} className="soft" /></button>}
    <label className="search">
      <Search size={18} />
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search shops and items" aria-label="Search purchases" />
      {q && <button className="icon-btn sm" aria-label="Clear search" onClick={() => setQ("")}><X size={16} /></button>}
    </label>
    <div className="chips h-scroll" role="group" aria-label="Filter purchases">
      {FILTERS.map(([id, label]) => <button key={id} aria-pressed={f === id} className={`chip ${f === id ? "on" : ""}`} onClick={() => setF(id)}>{label}{id === "waiting" && waiting > 0 && <span className="chip-count warn">{waiting}</span>}</button>)}
    </div>
    <ErrorState error={data.error} onRetry={data.reload} />
    {data.loading && <div className="block"><SkeletonList rows={4} /></div>}
    {data.data && !groups.length && (q
      ? <p className="empty">Nothing matches “{q}”.</p>
      : <Empty title={f === "all" ? "No purchases yet" : "Nothing here"} body={f === "all" ? "Add one and it shows up here, with where your share went." : undefined}>
          {f === "all" && <button className="button primary" onClick={() => navigate("/add")}>Add a purchase</button>}
        </Empty>)}
    {groups.map(g => <section key={g.month} className="block"><p className="micro">{monthLabel(g.month)}</p><div className="card list">{g.rows.map(r => <div key={r.id} className="receipt-item"><ReceiptRow r={r} />{r.copyOf && <CopyBar r={r} />}</div>)}</div></section>)}
  </div>;
}

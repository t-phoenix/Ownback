"use client";

/** Gmail invoices: connect, fetch by hand, run history, read, correct (docs/22). Emails are never kept, here or on the server. */
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, ExternalLink, History, Mail, RefreshCw, Search, X } from "lucide-react";
import { useApp } from "../app-context";
import { Sheet, Spinner } from "../ui";
import { Empty, ErrorState, Skeleton, SkeletonList } from "../states";
import { api, ApiError, type AiScope, type GmailRun, type GmailState, type Invoice, type InvoiceRow } from "../../lib/api";
import { refreshAll, useApi } from "../../lib/use-api";
import { errorCopy } from "../../lib/copy";
import { fmtLocal, fmtUsd6 } from "../../lib/money";
import { FlowHead } from "./home";
import { AiSheet, RunningJob } from "./credit";

const CATEGORIES = ["groceries", "eating_out", "shopping", "electronics", "fashion", "home", "transport", "travel", "software", "subscriptions", "entertainment", "bills", "education", "finance", "other", "private"];
export const categoryName = (c: string) => { const s = c.replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };
export const shortDay = (d?: string | null) => { if (!d) return ""; const t = new Date(`${d.slice(0, 10)}T00:00:00`); return Number.isNaN(t.getTime()) ? "" : t.toLocaleDateString([], { day: "numeric", month: "short", year: t.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };
const when = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function SpendTabs({ on }: { on: "/receipts" | "/invoices" | "/insights" }) {
  const { navigate } = useApp();
  return <nav className="segmented gm-tabs" aria-label="Receipts, invoices and insights">
    {([["/receipts", "Receipts"], ["/invoices", "Invoices"], ["/insights", "Insights"]] as const).map(([p, label]) => <button key={p} className={on === p ? "on" : ""} aria-current={on === p ? "page" : undefined} onClick={() => navigate(p, { dir: "fwd" })}>{label}</button>)}
  </nav>;
}

function useGmail() {
  const [scanning, setScanning] = useState(false);
  const g = useApi("gmail", api.gmailState, { pollMs: scanning ? 2_500 : undefined });
  const now = g.data?.state === "scanning";
  useEffect(() => { if (scanning && !now) refreshAll(); setScanning(now); }, [now]); // eslint-disable-line react-hooks/exhaustive-deps
  return g;
}

const runTitle = (r: GmailRun) => r.status === "running" ? "Looking through your inbox…" : r.status === "failed" ? "Didn't finish" : r.found ? `${r.found} new invoice${r.found > 1 ? "s" : ""}` : "Nothing new";
const runError = { revoked: "Google ended our access. Connect again.", google_busy: "Google was too busy. Try again in a few minutes.", ours: "Something went wrong on our side. Try again." } as const;

/** Connect, or fetch new invoices with the last run and its history. */
export function GmailPanel() {
  const { notify } = useApp();
  const gmail = useGmail();
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(false);
  const [back, setBack] = useState("");
  const g = gmail.data;
  if (gmail.error && !g) return <ErrorState error={gmail.error} onRetry={gmail.reload} />;
  if (!g) return <Skeleton h={120} />;
  if (g.enabled === false && !g.email) return null;
  const act = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); } catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); } setBusy(false); };
  const connect = () => act(async () => { window.location.href = (await api.gmailConnect()).authUrl; });
  const fetchNow = () => act(async () => { await api.gmailFetch(back === "" ? undefined : Number(back)); setBack(""); await gmail.reload(); });
  const off = g.state === "none" || g.state === "no_access" || g.state === "revoked", scanning = g.state === "scanning", last = g.lastRun;
  return <section className="card gmail" aria-label="Gmail">
    <div className="gmail-top">
      <span className="mini-icon"><Mail size={20} /></span>
      <div className="row-main">
        {off ? <>
          <div className="row-title">{g.state === "revoked" ? "Gmail disconnected" : "Find invoices in Gmail"}</div>
          <div className="row-sub wrap">{g.state === "revoked" ? "Google ended our access. What you already have stays." : "We search for order and invoice emails only, read-only. We never send, delete or keep emails."}</div>
        </> : <>
          <div className="row-title">{scanning ? "Looking through your inbox…" : g.email}</div>
          <div className="row-sub wrap" role="status">{scanning ? `${last?.checked ?? 0} emails checked, ${last?.found ?? 0} invoices found`
            : last ? `Last checked ${when(last.finishedAt ?? last.startedAt)} · ${last.status === "failed" ? runError[last.error ?? "ours"] : runTitle(last)}` : "Not checked yet"}</div>
        </>}
      </div>
      {!off && <button className="icon-btn" aria-label="Fetch history" title="Fetch history" onClick={() => setHistory(true)}><History size={19} /></button>}
    </div>
    {off ? <button className="button secondary full" disabled={busy} onClick={connect}>{busy ? <Spinner /> : null} {g.state === "revoked" ? "Reconnect Gmail" : "Connect Gmail"}</button>
      : scanning ? <button className="button quiet full" disabled={busy} onClick={() => act(async () => { await api.gmailStop(); await gmail.reload(); })}>Stop</button>
      : <div className="gm-fetch">
          <button className="button primary" disabled={busy} onClick={fetchNow}>{busy ? <Spinner /> : <RefreshCw size={17} />} {last ? "Fetch new invoices" : "Fetch invoices"}</button>
          <label className="field"><span className="sr-only">How far back</span><select value={back} onChange={e => setBack(e.target.value)}>
            <option value="">{last ? "Since last time" : "Last 3 months"}</option><option value="6">Last 6 months</option><option value="12">Last 12 months</option><option value="36">Last 3 years</option><option value="0">Everything</option>
          </select></label>
        </div>}
    {off && <p className="fineprint gm-legal">Invoices you choose are read by a private AI model on 0G; we keep details like shop, items, amounts and dates. The use of information received from Gmail APIs will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements. <a href="/privacy">Privacy</a></p>}
    <RunHistory open={history} onClose={() => setHistory(false)} />
  </section>;
}

function RunHistory({ open, onClose }: { open: boolean; onClose: () => void }) {
  const runs = useApi(open ? "gmail:runs" : null, api.gmailRuns);
  return <Sheet open={open} title="Fetch history" onClose={onClose}>
    <p className="sub">Each time we looked in your Gmail.</p>
    <ErrorState error={runs.error} onRetry={runs.reload} />
    {runs.loading && <SkeletonList rows={3} />}
    {runs.data && !runs.data.runs.length && <Empty title="No runs yet" body="Press Fetch invoices to start." />}
    {!!runs.data?.runs.length && <div className="card list">{runs.data.runs.map(r => <div key={r.id} className="row">
      <span className="row-main"><span className="row-title">{runTitle(r)}</span>
        <span className="row-sub wrap">{when(r.startedAt)} · emails from {shortDay(r.from)} to {shortDay(r.to)}</span>
        {r.status === "failed" && <span className="row-sub wrap warn-text">{runError[r.error ?? "ours"]}</span>}
      </span>
      <span className="row-end"><span className="row-sub">{r.checked.toLocaleString()} checked</span>{r.status === "stopped" && <span className="row-sub">Stopped</span>}</span>
    </div>)}</div>}
  </Sheet>;
}

let finishing: { code: string; done: Promise<unknown> } | null = null; // React runs effects twice in dev, and a Google code works once
/** Google sends the browser here with a one-time code after `#`. Only the signed-in person who started it can finish. */
export function GmailFinish() {
  const { navigate, notify } = useApp();
  const [err, setErr] = useState("");
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1)), code = h.get("code"), state = h.get("state");
    history.replaceState(history.state, "", window.location.pathname);
    if (code && state) finishing = { code, done: api.gmailFinish(code, state) };
    if (!finishing) { setErr("You didn't give access, so nothing was connected."); return; }
    let live = true;
    finishing.done.then(async () => { await api.gmailFetch().catch(() => {}); if (!live) return; finishing = null; refreshAll(); notify("Gmail connected"); navigate("/invoices"); },
      e => {
        if (!live) return; finishing = null;
        const reason = e instanceof ApiError ? (e.details as { reason?: string } | undefined)?.reason : undefined;
        setErr(reason === "gmail_scope" ? "Google's permission box wasn't ticked. Connect again and tick “View your email messages”."
          : reason === "gmail_state" ? "That link expired or belongs to another account. Connect again." : errorCopy(e instanceof ApiError ? e.code : undefined));
      });
    return () => { live = false; };
  }, [navigate, notify]);
  return <div className="page flow narrow center">
    {!err ? <div className="gm-job" role="status"><Spinner size={34} /><h1 className="h-title">Connecting Gmail…</h1></div>
      : <div role="alert"><h1 className="h-title">Gmail isn't connected</h1><p className="sub">{err}</p><button className="button primary" onClick={() => navigate("/invoices")}>Back to invoices</button></div>}
  </div>;
}

const checkCopy: Record<string, string> = {
  total: "We couldn't find this total in the email", currency: "We couldn't confirm the currency", unsure: "The AI wasn't sure", sender: "Gmail couldn't confirm who sent it",
  scanned_pdf: "The invoice is a scanned PDF", image_only: "The invoice is only a picture", no_fx: "We have no exchange rate for this currency",
};
const FILTERS = [["found", "To read"], ["check", "Check these"], ["read", "Read"], ["all", "All"]] as const;

export function Invoices() {
  const { navigate } = useApp();
  const gmail = useApi("gmail", api.gmailState);
  const credit = useApi("ai:credit", api.aiCredit);
  const [picked, setF] = useState<(typeof FILTERS)[number][0] | null>(null);
  const [typed, setTyped] = useState(""), [q, setQ] = useState("");
  const [limit, setLimit] = useState(100);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<AiScope | null>(null);
  const n = gmail.data?.counts;
  const f = picked ?? (n?.waiting ? "found" : n?.toCheck ? "check" : "all");
  useEffect(() => { const t = setTimeout(() => setQ(typed.trim()), 250); return () => clearTimeout(t); }, [typed]);
  const list = useApi(gmail.data ? `gmail:list:${f}:${limit}:${q}` : null, () => api.invoices({ state: f, q, limit }));
  const items = list.data?.items ?? [];
  const canRead = f === "found" && gmail.data?.state !== "revoked" && !credit.data?.job;
  const toggle = (id: string) => setSel(s => { const x = new Set(s); if (!x.delete(id)) x.add(id); return x; });
  // A filter or search can hide a ticked row; only what is on screen is ever sent.
  const chosen = items.filter(i => sel.has(i.messageId)).map(i => i.messageId);
  return <div className="page">
    <header className="page-head"><div><p className="kicker">From your Gmail</p><h1 className="h-page">Invoices</h1></div></header>
    <SpendTabs on="/invoices" />
    <GmailPanel />
    {credit.data?.job && <section className="card gm-pad gm-gap"><RunningJob key={credit.data.job.id} id={credit.data.job.id} onDone={refreshAll} /></section>}
    <div className="gm-gap"><label className="search"><Search size={18} />
      <input value={typed} onChange={e => setTyped(e.target.value)} placeholder="Search shops and items" aria-label="Search invoices" maxLength={60} />
      {typed && <button className="icon-btn sm" aria-label="Clear search" onClick={() => setTyped("")}><X size={16} /></button>}
    </label></div>
    <div className="chips h-scroll" role="tablist" aria-label="Filter invoices">{FILTERS.map(([id, label]) => {
      const c = id === "found" ? n?.waiting : id === "check" ? n?.toCheck : id === "read" ? n?.read : undefined;
      return <button key={id} role="tab" aria-selected={f === id} className={`chip ${f === id ? "on" : ""}`} onClick={() => { setF(id); setSel(new Set()); setLimit(100); }}>{label}{!!c && <span className={`chip-count ${id === "check" ? "warn" : ""}`}>{c}</span>}</button>;
    })}</div>
    <ErrorState error={list.error} onRetry={list.reload} />
    {list.loading && <div className="block"><SkeletonList rows={4} /></div>}
    {list.data && !items.length && (q ? <p className="empty">Nothing matches “{q}”.</p> : <Empty title={f === "found" ? "Nothing waiting to be read" : f === "check" ? "Nothing to check" : "No invoices yet"} body={f === "all" ? "Fetch from Gmail and they show up here." : undefined} />)}
    {!!items.length && <div className="card list gm-gap">{items.map(i => canRead
      ? <label key={i.messageId} className="row gm-pick"><input type="checkbox" checked={sel.has(i.messageId)} onChange={() => toggle(i.messageId)} /><InvoiceLine i={i} /></label>
      : <button key={i.messageId} className="row" onClick={() => navigate(`/invoices/${encodeURIComponent(i.messageId)}`)}><InvoiceLine i={i} /></button>)}</div>}
    {list.data?.nextBefore && limit < 500 && <button className="button quiet full gm-gap" onClick={() => setLimit(500)}>Show more</button>}
    {canRead && items.length > 0 && <div className="dock sticky"><button className="button primary full" onClick={() => setAsk({ kind: "read", ...(chosen.length ? { ids: chosen } : q ? { ids: items.map(i => i.messageId) } : {}) })}>
      {chosen.length ? `Read ${chosen.length} selected` : q ? `Read these ${items.length}` : `Read all ${n?.waiting ?? items.length}`}</button></div>}
    <AiSheet scope={ask} title="Read invoices" onClose={() => { setAsk(null); setSel(new Set()); refreshAll(); }} />
  </div>;
}

function InvoiceLine({ i }: { i: InvoiceRow }) {
  const refund = i.docType === "refund";
  return <>
    <span className="row-main"><span className="row-title">{i.shop || "Unknown shop"}</span>
      <span className="row-sub">{[shortDay(i.date), i.state === "found" || i.state === "queued" ? "Not read yet" : i.state === "failed" ? "Couldn't be read; try again" : i.summary || (i.category && categoryName(i.category))].filter(Boolean).join(" · ")}</span></span>
    <span className="row-end">{i.amountUsd6 && <span className="row-value">{refund ? "+" : ""}{fmtUsd6(i.amountUsd6)}</span>}
      <span className={`row-sub ${i.state === "check" ? "warn-text" : ""}`}>{i.state === "check" ? "Check this" : i.duplicateOf ? "Same order" : refund && i.state === "read" ? "Refund" : i.local && i.local.currency !== "USD" ? fmtLocal(i.local.amount, i.local.currency) : ""}</span></span>
  </>;
}

export function InvoiceDetail({ id }: { id: string }) {
  const { navigate, back, notify } = useApp();
  const inv = useApi(`gmail:one:${id}`, () => api.invoice(id));
  const [edit, setEdit] = useState(false);
  const [ask, setAsk] = useState<AiScope | null>(null);
  const [forget, setForget] = useState(false);
  const i = inv.data;
  const facts = useMemo(() => (i ? rowsOf(i) : []), [i]);
  const fillable = i && i.state === "read" && i.docType !== "refund" && !i.purchaseId && !i.duplicateOf && i.category !== "private" && !!i.facts.items?.length;
  return <div className="page narrow">
    <FlowHead title={i?.shop || "Invoice"} back="/invoices" />
    <ErrorState error={inv.error} onRetry={inv.reload} />
    {!i && !inv.error && <Skeleton h={220} />}
    {i && <>
      <section className="card gm-balance">
        <p className="micro">{i.docType === "refund" ? "Refund" : categoryName(i.docType ?? "invoice")} · {shortDay(i.date)}</p>
        <p className="gm-big">{i.local ? fmtLocal(i.local.amount, i.local.currency) : i.amountUsd6 ? fmtUsd6(i.amountUsd6) : "No amount yet"}</p>
        {i.amountUsd6 && i.local?.currency !== "USD" && <p className="sub">{fmtUsd6(i.amountUsd6)} at the rate on {shortDay(i.facts.fxDate ?? i.date)}</p>}
      </section>
      {i.state === "check" && !edit && <div className="callout warn gm-gap"><AlertCircle size={18} /><div><strong>Please check this one</strong><p>{checkCopy[i.checkReason ?? ""] ?? "Something didn't add up"}. It isn't in your insights until you confirm it.</p></div></div>}
      {i.duplicateOf && <p className="sub gm-gap">This is the same order as another email, so it's counted once.</p>}
      {edit ? <FixForm i={i} onDone={() => { setEdit(false); refreshAll(); }} /> : <>
        {!!i.facts.items?.length && <section className="block"><p className="micro">Items</p><div className="card list">{i.facts.items.map((x, k) => <div key={k} className="row"><span className="row-main"><span className="row-title">{x.name}</span><span className="row-sub">{[x.brand, x.qty > 1 ? `${x.qty} of them` : ""].filter(Boolean).join(" · ")}</span></span>{x.lineTotal && i.local && <span className="row-value">{fmtLocal(x.lineTotal, i.local.currency)}</span>}</div>)}</div></section>}
        {!!facts.length && <section className="block"><p className="micro">Details</p><dl className="card gm-facts gm-pad">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>}
        <div className="dock">
          {fillable && <button className="button primary full" onClick={() => setAsk({ kind: "match", ids: [i.messageId] })}>Fill my jars from this</button>}
          {i.purchaseId && <button className="button primary full" onClick={() => navigate(`/add/${i.purchaseId}`)}>See where your share goes</button>}
          {(i.state === "read" || i.state === "check") && <button className={`button full ${i.state === "check" ? "primary" : "secondary"}`} onClick={() => setEdit(true)}>{i.state === "check" ? "Check and confirm" : "Correct something"}</button>}
          {/* shortcut: opens in the browser's first Gmail account; add the account picker if people use several */}
          <a className="button quiet full" href={`https://mail.google.com/mail/#all/${encodeURIComponent(i.messageId)}`} target="_blank" rel="noreferrer">Open in Gmail <ExternalLink size={15} /></a>
          <button className="button quiet full" onClick={() => setForget(true)}>Forget this invoice</button>
        </div>
      </>}
      <p className="fineprint">We keep these details, not the email.</p>
    </>}
    <AiSheet scope={ask} title="Fill my jars" onClose={() => { setAsk(null); refreshAll(); }} />
    <Sheet open={forget} title="Forget this invoice?" onClose={() => setForget(false)}>
      <p className="sub">Its details leave Ownback and your insights. The email stays in your Gmail.</p>
      <div className="dock"><button className="button primary full" onClick={async () => { try { await api.invoiceForget(id); setForget(false); refreshAll(); notify("Forgotten"); back("/invoices"); } catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); } }}>Forget it</button>
        <button className="button quiet full" onClick={() => setForget(false)}>Keep it</button></div>
    </Sheet>
  </div>;
}

function rowsOf(i: Invoice): [string, string][] {
  const m = (v?: string | null) => (v && i.local ? fmtLocal(v, i.local.currency) : null), f = i.facts;
  return ([["Category", i.category && categoryName(i.category)], ["Payment", i.payStatus && categoryName(i.payStatus)], ["Paid with", f.payMethod], ["Order", i.orderNo], ["Invoice", i.invoiceNo], ["Sold by", f.legalName],
    ["Subtotal", m(f.subtotal)], ["Delivery", m(f.shipping)], ["Discount", m(f.discount)], [f.taxType || "Tax", m(f.tax)], ["Tip", m(f.tip)], ["Seller tax number", f.sellerTaxId],
    ["Due", shortDay(i.dueOn)], ["Renews", shortDay(i.renewsOn)], ["Trial ends", shortDay(f.trialEndsOn)], ["Return by", shortDay(i.returnBy)], ["Delivery on", shortDay(f.deliveryOn)], ["Sent by", i.senderDomain]] as [string, string | null | undefined][])
    .filter((r): r is [string, string] => !!r[1]);
}

function FixForm({ i, onDone }: { i: Invoice; onDone: () => void }) {
  const [v, setV] = useState({ shop: i.shop, total: i.local?.amount ?? "", currency: i.local?.currency ?? "INR", date: i.date?.slice(0, 10) ?? "", category: i.category ?? "other" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const ok = v.shop.trim() && /^\d{1,11}(\.\d{1,2})?$/.test(v.total) && Number(v.total) > 0 && /^[A-Za-z]{3}$/.test(v.currency) && v.date;
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV(o => ({ ...o, [k]: e.target.value }));
  return <form className="card gm-pad gm-form gm-gap" onSubmit={async e => {
    e.preventDefault(); if (!ok || busy) return; setBusy(true); setErr("");
    try { await api.invoiceFix(i.messageId, { ...v, shop: v.shop.trim() }); onDone(); }
    catch (x) { setErr((x instanceof ApiError && (x.details as { reason?: string } | undefined)?.reason === "no_fx") ? "We have no exchange rate for that currency." : errorCopy(x instanceof ApiError ? x.code : undefined)); setBusy(false); }
  }}>
    <label className="field">Shop<input value={v.shop} onChange={set("shop")} maxLength={80} /></label>
    <div className="gm-two"><label className="field">Total<input value={v.total} onChange={set("total")} inputMode="decimal" /></label><label className="field">Currency<input value={v.currency} onChange={set("currency")} maxLength={3} autoCapitalize="characters" /></label></div>
    <div className="gm-two"><label className="field">Date<input type="date" value={v.date} onChange={set("date")} /></label><label className="field">Category<select value={v.category} onChange={set("category")}>{CATEGORIES.map(c => <option key={c} value={c}>{categoryName(c)}</option>)}</select></label></div>
    {err && <p className="error" role="alert">{err}</p>}
    <button className="button primary full" disabled={!ok || busy}>{busy ? <Spinner /> : <Check size={17} />} This is right</button>
  </form>;
}

/** Settings: disconnect, and choose whether the details go too. */
export function GmailSettings() {
  const { notify, navigate } = useApp();
  const gmail = useApi<GmailState>("gmail", api.gmailState);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  if (!gmail.data?.email) return null;
  const go = async (forget: boolean) => { setBusy(true); try { await api.gmailDisconnect(forget); setOpen(false); refreshAll(); notify("Gmail disconnected"); } catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); } setBusy(false); };
  return <section className="block"><p className="micro">Gmail</p><div className="card list">
    <button className="row" onClick={() => navigate("/invoices")}><span className="mini-icon"><Mail size={18} /></span><span className="row-main"><span className="row-title">{gmail.data.email}</span><span className="row-sub">Read-only</span></span></button>
    <button className="row" onClick={() => setOpen(true)}><span className="row-main row-title bad-text">Disconnect Gmail</span></button>
  </div>
    <Sheet open={open} title="Disconnect Gmail?" onClose={() => setOpen(false)}>
      <p className="sub">We give our access back to Google straight away and delete the sign-in. Purchases already in your jars stay.</p>
      <div className="dock"><button className="button primary full" disabled={busy} onClick={() => go(false)}>Disconnect, keep my invoices</button>
        <button className="button quiet full bad-text" disabled={busy} onClick={() => go(true)}>Disconnect and delete my invoices</button></div>
    </Sheet>
  </section>;
}

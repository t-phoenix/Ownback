"use client";

/** Gmail invoices: connect, fetch by hand, run history, read, correct (docs/22). Emails are never kept, here or on the server. */
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, ChevronRight, CircleSlash, ExternalLink, History, Lock, Mail, MailCheck, MailX, RefreshCw } from "lucide-react";
import { useApp } from "../app-context";
import { Sheet, Spinner } from "../ui";
import { Empty, ErrorState, Skeleton, SkeletonList } from "../states";
import { api, ApiError, type AiScope, type GmailRun, type GmailState, type Invoice } from "../../lib/api";
import { refreshAll, useApi } from "../../lib/use-api";
import { errorCopy } from "../../lib/copy";
import { fmtLocal, fmtUsd6 } from "../../lib/money";
import { FlowHead } from "./home";
import { canFill } from "../../lib/invoice-groups";
import { AiSheet } from "./credit";
import { ShopIcon } from "./invoice-icons";
import { gmailLine } from "../../lib/gmail-line";

const CATEGORIES = ["groceries", "eating_out", "shopping", "electronics", "fashion", "home", "transport", "travel", "software", "subscriptions", "entertainment", "bills", "education", "finance", "other", "private"];
export const categoryName = (c: string) => { const s = c.replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };
export const shortDay = (d?: string | null) => { if (!d) return ""; const t = new Date(`${d.slice(0, 10)}T00:00:00`); return Number.isNaN(t.getTime()) ? "" : t.toLocaleDateString([], { day: "numeric", month: "short", year: t.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };
/** "7 Dec 2026, 2:32 pm": when the email was sent. Falls back to the day when the time isn't known. */
export const fullWhen = (at?: string, day?: string | null) => at ? new Date(at).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : day ? new Date(`${day.slice(0, 10)}T00:00:00`).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "";
const when = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function SpendTabs({ on }: { on: "/receipts" | "/invoices" | "/insights" }) {
  const { navigate } = useApp();
  return <nav className="segmented gm-tabs" aria-label="Purchases, Gmail and spending">
    {([["/receipts", "Purchases"], ["/invoices", "From Gmail"], ["/insights", "Spending"]] as const).map(([p, label]) => <button key={p} className={on === p ? "on" : ""} aria-current={on === p ? "page" : undefined} onClick={() => navigate(p, { dir: "fwd" })}>{label}</button>)}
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

const connectGmail = async () => { window.location.href = (await api.gmailConnect()).authUrl; };

/** One line for every state of the Gmail connection, wherever it's offered: Add, Settings and Spending. */
export function GmailLine({ onOpen }: { onOpen?: () => void }) {
  const { navigate, notify } = useApp();
  const gmail = useGmail(), [busy, setBusy] = useState(false);
  if (!gmail.data) return gmail.error ? <ErrorState error={gmail.error} onRetry={gmail.reload} /> : <Skeleton h={70} />;
  const l = gmailLine(gmail.data);
  const go = async () => {
    if (l.go === "open") { onOpen?.(); navigate("/invoices"); return; }
    setBusy(true); try { await connectGmail(); } catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); setBusy(false); }
  };
  const body = <><span className={`mini-icon ${l.warn ? "warn" : ""}`}>{l.busy ? <Spinner size={20} /> : l.warn ? <MailX size={20} /> : gmail.data.email ? <MailCheck size={20} /> : <Mail size={20} />}</span>
    <span className="row-main"><span className="row-title">{l.title}</span><span className="row-sub wrap">{l.sub}</span></span></>;
  if (!l.go) return <div className="card row gm-line off">{body}</div>;
  return <button className="card row gm-line" disabled={busy} onClick={go}>{body}{l.go === "connect" ? <span className="gm-line-cta">{busy ? <Spinner /> : l.warn ? "Reconnect" : "Connect"}</span> : <ChevronRight size={18} className="soft" />}</button>;
}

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
  if (g.enabled === false && !g.email) return <GmailLine />;
  const act = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); } catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); } setBusy(false); };
  const connect = () => act(connectGmail);
  const fetchNow = () => act(async () => { await api.gmailFetch(back === "" ? undefined : Number(back)); setBack(""); await gmail.reload(); });
  const off = g.state === "none" || g.state === "no_access" || g.state === "revoked", scanning = g.state === "scanning", last = g.lastRun;
  return <section className="card gmail" aria-label="Gmail">
    <div className="gmail-top">
      <span className={`mini-icon ${g.state === "revoked" || (!scanning && last?.status === "failed") ? "warn" : ""}`}>{scanning ? <Spinner size={20} /> : g.state === "revoked" ? <MailX size={20} /> : <Mail size={20} />}</span>
      <div className="row-main">
        {off ? <>
          <div className="row-title">{g.state === "revoked" ? "Gmail disconnected" : "Find invoices in Gmail"}</div>
          <div className="row-sub wrap">{g.state === "revoked" ? "Google ended our access. What you already have stays." : "We search for order and invoice emails only, read-only. We never send, delete or keep emails."}</div>
        </> : <>
          <div className="row-title gm-email">{scanning ? "Looking through your inbox…" : g.email}</div>
          <div className="row-sub wrap" role="status">{scanning ? "You can leave this page; it carries on."
            : last ? `Last checked ${when(last.finishedAt ?? last.startedAt)} · ${last.status === "failed" ? runError[last.error ?? "ours"] : runTitle(last)}` : "Not checked yet"}</div>
        </>}
      </div>
      {!off && <button className="icon-btn" aria-label="Fetch history" title="Fetch history" onClick={() => setHistory(true)}><History size={19} /></button>}
    </div>
    {off ? <button className="button secondary full" disabled={busy} onClick={connect}>{busy ? <Spinner /> : null} {g.state === "revoked" ? "Reconnect Gmail" : "Connect Gmail"}</button>
      : scanning ? <><div className="gm-meter" role="progressbar" aria-label="Looking through your inbox" /><dl className="gm-stats"><div><dt>Emails checked</dt><dd>{(last?.checked ?? 0).toLocaleString()}</dd></div><div><dt>Invoices found</dt><dd>{(last?.found ?? 0).toLocaleString()}</dd></div></dl><button className="button quiet full" disabled={busy} onClick={() => act(async () => { await api.gmailStop(); await gmail.reload(); })}>Stop</button></>
      : <div className="gm-fetch">
          <button className="button primary" disabled={busy} onClick={fetchNow}>{busy ? <Spinner /> : <RefreshCw size={17} />} {last ? "Fetch new invoices" : "Fetch invoices"}</button>
          <label className="field"><span className="sr-only">How far back</span><select value={back} onChange={e => setBack(e.target.value)}>
            <option value="">{last ? "Since last time" : "Last 3 months"}</option><option value="6">Last 6 months</option><option value="12">Last 12 months</option><option value="36">Last 3 years</option><option value="0">Everything</option>
          </select></label>
        </div>}
    {off && <p className="fineprint gm-legal"><Lock size={13} /> Invoices you choose are read by a private AI model on 0G; we keep details like shop, items, amounts and dates. The use of information received from Gmail APIs will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements. <a href="/privacy">Privacy</a></p>}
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
      <span className={`mini-icon sm ${r.status === "failed" ? "warn" : ""}`}>{r.status === "running" ? <Spinner size={16} /> : r.status === "failed" ? <AlertCircle size={17} /> : r.status === "stopped" ? <CircleSlash size={17} /> : <MailCheck size={17} />}</span>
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
export function InvoiceDetail({ id }: { id: string }) {
  const { navigate, back, notify } = useApp();
  const inv = useApi(`gmail:one:${id}`, () => api.invoice(id));
  const [edit, setEdit] = useState(false);
  const [ask, setAsk] = useState<AiScope | null>(null);
  const [forget, setForget] = useState(false);
  const i = inv.data;
  const facts = useMemo(() => (i ? rowsOf(i) : []), [i]);
  const fillable = i && canFill(i);
  return <div className="page narrow">
    <FlowHead title={i?.shop || "Invoice"} back="/invoices" />
    <ErrorState error={inv.error} onRetry={inv.reload} />
    {!i && !inv.error && <Skeleton h={220} />}
    {i && <>
      <section className="card gm-balance">
        <span className="gm-kind"><ShopIcon face={i} doc={i.docType} size={52} /></span>
        <p className="micro">{i.docType === "refund" ? "Refund" : categoryName(i.docType ?? "invoice")} · {fullWhen(i.at, i.date)}</p>
        <p className="gm-big">{i.local ? fmtLocal(i.local.amount, i.local.currency) : i.amountUsd6 ? fmtUsd6(i.amountUsd6) : "No amount yet"}</p>
        {i.amountUsd6 && i.local?.currency !== "USD" && <p className="sub">{fmtUsd6(i.amountUsd6)} at the rate on {shortDay(i.facts.fxDate ?? i.date)}</p>}
      </section>
      {i.state === "check" && !edit && <div className="callout warn gm-gap"><AlertCircle size={18} /><div><strong>Please check this one</strong><p>{checkCopy[i.checkReason ?? ""] ?? "Something didn't add up"}. It isn't in your insights until you confirm it.</p></div></div>}
      {i.duplicateOf && <p className="sub gm-gap">This is the same order as another email, so it's counted once.</p>}
      {edit ? <FixForm i={i} onDone={() => { setEdit(false); refreshAll(); }} /> : <>
        {!!i.facts.items?.length && <section className="block"><p className="micro">Items</p><div className="card list">{i.facts.items.map((x, k) => <div key={k} className="row"><span className="row-main"><span className="row-title">{x.name}</span><span className="row-sub">{[x.brand, x.qty > 1 ? `${x.qty} of them` : ""].filter(Boolean).join(" · ")}</span></span>{x.lineTotal && i.local && <span className="row-value">{fmtLocal(x.lineTotal, i.local.currency)}</span>}</div>)}</div></section>}
        {!!facts.length && <section className="block"><p className="micro">Details</p><dl className="card gm-facts gm-pad">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>}
        <div className="dock">
          {fillable && <button className="button primary full" onClick={() => setAsk({ kind: "match", ids: [i.messageId] })}>Fill my jars{(i.facts.items?.length ?? 0) > 1 ? ` from all ${i.facts.items!.length} items` : " from this"}</button>}
          {i.purchaseId && <button className="button primary full" onClick={() => navigate(`/add/${i.purchaseId}`)}>See where your share goes</button>}
          {(i.state === "read" || i.state === "check") && <button className={`button full ${i.state === "check" ? "primary" : "secondary"}`} onClick={() => setEdit(true)}>{i.state === "check" ? "Check and confirm" : "Correct something"}</button>}
          {/* shortcut: opens in the browser's first Gmail account; add the account picker if people use several */}
          <a className="button quiet full" href={`https://mail.google.com/mail/#all/${encodeURIComponent(i.messageId)}`} target="_blank" rel="noreferrer">Open in Gmail <ExternalLink size={15} /></a>
          <button className="button quiet full" onClick={() => setForget(true)}>Forget this invoice</button>
        </div>
      </>}
      <p className="fineprint">We keep these details, not the email.</p>
    </>}
    <AiSheet scope={ask} title="Fill my jars" onClose={() => { setAsk(null); refreshAll(); }} onReview={() => navigate("/receipts/review")} />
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
    ["Due", i.payStatus !== "paid" && shortDay(i.dueOn)], ["Renews", shortDay(i.renewsOn)], ["Trial ends", shortDay(f.trialEndsOn)], ["Return by", shortDay(i.returnBy)], ["Delivery on", shortDay(f.deliveryOn)], ["Sent by", i.senderDomain]] as [string, string | false | null | undefined][])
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
  if (!gmail.data?.email) return <section className="block"><p className="micro">Gmail</p><GmailLine /></section>;
  const go = async (forget: boolean) => { setBusy(true); try { await api.gmailDisconnect(forget); setOpen(false); refreshAll(); notify("Gmail disconnected"); } catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); } setBusy(false); };
  return <section className="block"><p className="micro">Gmail</p><div className="card list">
    <button className="row" onClick={() => navigate("/invoices")}><span className={`mini-icon ${gmail.data.state === "revoked" ? "warn" : ""}`}>{gmail.data.state === "revoked" ? <MailX size={18} /> : <Mail size={18} />}</span><span className="row-main"><span className="row-title">{gmail.data.email}</span><span className="row-sub">{gmail.data.state === "revoked" ? "Disconnected by Google. Open to reconnect" : `${gmailLine(gmail.data).title} · read-only`}</span></span><ChevronRight size={18} className="soft" /></button>
    <button className="row" onClick={() => setOpen(true)}><span className="row-main row-title bad-text">Disconnect Gmail</span></button>
  </div>
    <Sheet open={open} title="Disconnect Gmail?" onClose={() => setOpen(false)}>
      <p className="sub">We give our access back to Google straight away and delete the sign-in. Purchases already in your jars stay.</p>
      <div className="dock"><button className="button primary full" disabled={busy} onClick={() => go(false)}>Disconnect, keep my invoices</button>
        <button className="button quiet full bad-text" disabled={busy} onClick={() => go(true)}>Disconnect and delete my invoices</button></div>
    </Sheet>
  </section>;
}

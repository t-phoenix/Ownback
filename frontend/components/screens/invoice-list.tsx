"use client";

/** The invoice list: by sender or by date, tick what to read, and clear away what isn't an invoice (docs/22 § Filtered out). */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronDown, CircleAlert, CircleCheck, ExternalLink, EyeOff, Inbox, ListFilter, ReceiptText, RotateCcw, ScanText, Search, Store, Trash2, X } from "lucide-react";
import { useApp } from "../app-context";
import { Sheet, Spinner } from "../ui";
import { Empty, ErrorState, SkeletonList } from "../states";
import { api, ApiError, type AiJob, type AiScope, type InvoiceRow } from "../../lib/api";
import { refreshAll, useApi } from "../../lib/use-api";
import { errorCopy } from "../../lib/copy";
import { fmtLocal, fmtUsd6 } from "../../lib/money";
import { canFill, groupRows, type Group } from "../../lib/invoice-groups";
import { ColorIcon } from "../color-icon";
import { AiSheet, RunningJob } from "./credit";
import { categoryName, fullWhen, GmailPanel, SpendTabs } from "./gmail";
import { docName, ShopIcon } from "./invoice-icons";

const TABS = [["found", "To read"], ["check", "Check these"], ["read", "Read"], ["all", "All"], ["filtered", "Filtered out"]] as const;
type Tab = (typeof TABS)[number][0];
type Action = "remove" | "hide_sender" | "undo" | "restore" | "forget";
const WHY: Record<string, string> = { newsletter: "Looks like a newsletter", finance: "Trade or statement", removed: "You removed it", hidden_sender: "You hid this sender", not_invoice: "Read, but not an invoice" };
const PAGE = 500, FILL_MAX = 20; // the review screen holds 40
const AMOUNTS = "ob:gmail:amounts"; // the user said yes once on this device
const saidYes = () => { try { return localStorage.getItem(AMOUNTS) === "1"; } catch { return false; } };
const many = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

export function Invoices() {
  const { navigate, notify } = useApp();
  const gmail = useApi("gmail", api.gmailState);
  const credit = useApi("ai:credit", api.aiCredit);
  const [picked, setTab] = useState<Tab | null>(null);
  const [typed, setTyped] = useState(""), [q, setQ] = useState("");
  const [by, setBy] = useState<"sender" | "date">("sender");
  const [before, setBefore] = useState<string>();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [gone, setGone] = useState<Set<string>>(new Set()); // leaves the screen at once, before the server answers
  const [ask, setAsk] = useState<AiScope | null>(null), [fill, setFill] = useState<AiScope | null>(null);
  const [forget, setForget] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  const n = gmail.data?.counts, job = credit.data?.job;
  const tab: Tab = picked ?? (n?.waiting ? "found" : n?.toCheck ? "check" : "all");
  useEffect(() => { const t = setTimeout(() => { setQ(typed.trim()); setBefore(undefined); }, 250); return () => clearTimeout(t); }, [typed]);
  const list = useApi(gmail.data ? `gmail:list:${tab}:${q}:${before ?? ""}` : null, () => api.invoices({ state: tab, q, before, limit: PAGE }), { pollMs: job?.kind === "read" ? 4_000 : undefined });
  const items = (list.data?.items ?? []).filter(i => !gone.has(i.messageId));
  useEffect(() => { setGone(new Set()); }, [list.data]);

  const canPick = tab !== "all", canRead = tab === "found" && gmail.data?.state !== "revoked" && !job;
  const free = items.filter(i => i.state !== "queued");
  // A search can hide a ticked row; only what is on screen is ever acted on.
  const chosen = free.filter(i => sel.has(i.messageId)).map(i => i.messageId);
  const clear = () => setSel(new Set());
  const toFill = tab === "read" ? free.filter(i => sel.has(i.messageId) && canFill(i)).map(i => i.messageId) : [];

  // Printed totals of unread emails: only after the user asks, then by itself for new ones.
  const [finding, setFinding] = useState(false), looked = useRef(0);
  const blank = tab === "found" && gmail.data?.enabled !== false && gmail.data?.state !== "revoked" ? items.filter(i => !i.local).length : 0;
  const findAmounts = async (asked: boolean) => {
    if (finding) return;
    setFinding(true);
    try {
      if (asked) try { localStorage.setItem(AMOUNTS, "1"); } catch { /* blocked: ask again next time */ }
      let found = 0;
      for (let left = 1; left > 0;) { const r = await api.gmailAmounts(); found += r.found; left = r.checked ? r.left : 0; if (r.found) await list.reload(); }
      if (asked) notify(found ? `Found ${many(found, "amount")}` : "No more amounts are printed in these emails");
    } catch (e) { if (asked) notify(errorCopy(e instanceof ApiError ? e.code : undefined)); }
    setFinding(false);
  };
  const waiting = n?.waiting ?? 0;
  useEffect(() => { if (blank && saidYes() && looked.current !== waiting) { looked.current = waiting; void findAmounts(false); } }, [blank, waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (ids: string[], on: boolean) => setSel(s => { const x = new Set(s); for (const id of ids) if (on) x.add(id); else x.delete(id); return x; });
  const go = (t: Tab) => { setTab(t); clear(); setOpen(new Set()); setBefore(undefined); };
  useEffect(() => {
    if (!sel.size) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".sheet-scrim")) setSel(new Set()); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [sel.size]);

  const act = async (action: Action, ids: string[], said: (n: number) => string) => {
    if (busy || !ids.length) return;
    setBusy(true); setGone(new Set(ids));
    try {
      const done = (await api.invoicesBulk(action, ids)).ids;
      clear(); refreshAll();
      notify(said(done.length), action === "remove" || action === "hide_sender" ? { label: "Undo", run: () => { api.invoicesBulk("undo", done).then(refreshAll, e => notify(errorCopy(e instanceof ApiError ? e.code : undefined))); } } : undefined);
    } catch (e) { setGone(new Set()); notify(errorCopy(e instanceof ApiError ? e.code : undefined)); }
    setBusy(false);
  };
  const remove = (ids: string[]) => act("remove", ids, x => `Removed ${many(x, "email")}`);
  const hide = (ids: string[], name?: string) => act("hide_sender", ids, x => name ? `Hid ${name}` : `Hid ${many(x, "email")} and their senders`);
  const restore = (ids: string[]) => act("restore", ids, x => `Moved ${many(x, "email")} back to To read`);
  const finished = (j: AiJob) => { refreshAll(); if (j.kind === "read") notify(j.done ? `Read ${many(j.done, "email")}` : "Nothing could be read"); };

  const groups = groupRows(items, by);
  const allOn = free.length > 0 && chosen.length === free.length;
  const row = (i: InvoiceRow, inSender: boolean) => <Row key={i.messageId} i={i} inSender={inSender} on={sel.has(i.messageId)} onPick={canPick ? on => pick([i.messageId], on) : undefined}
    onOpen={tab === "found" || tab === "filtered" ? undefined : () => navigate(`/invoices/${encodeURIComponent(i.messageId)}`)} />;

  return <div className="page">
    <header className="page-head"><div><p className="kicker">Orders and invoices in your inbox</p><h1 className="h-page">From Gmail</h1></div></header>
    <SpendTabs on="/invoices" />
    <div className="iv-layout">
      <aside className="iv-side">
        <GmailPanel />
        {job && <section className="card gm-pad"><RunningJob key={job.id} id={job.id} onDone={finished} /></section>}
      </aside>
      <div className="iv-main">
        <div className="chips h-scroll iv-tabs" role="group" aria-label="Filter invoices">{TABS.map(([id, label]) => {
          const c = id === "found" ? n?.waiting : id === "check" ? n?.toCheck : id === "read" ? n?.read : id === "filtered" ? n?.filtered : undefined;
          return <button key={id} aria-pressed={tab === id} className={`chip ${tab === id ? "on" : ""}`} onClick={() => go(id)}>{label}{!!c && <span className={`chip-count ${id === "check" ? "warn" : ""}`}>{c.toLocaleString()}</span>}</button>;
        })}</div>
        <div className="iv-tools">
          <label className="search"><Search size={18} />
            <input value={typed} onChange={e => setTyped(e.target.value)} placeholder="Search shops and items" aria-label="Search invoices" maxLength={60} />
            {typed && <button className="icon-btn sm" aria-label="Clear search" onClick={() => setTyped("")}><X size={16} /></button>}
          </label>
          <div className="segmented iv-by" role="group" aria-label="Group by">
            <button className={by === "sender" ? "on" : ""} aria-pressed={by === "sender"} onClick={() => setBy("sender")}><Store size={16} /> Sender</button>
            <button className={by === "date" ? "on" : ""} aria-pressed={by === "date"} onClick={() => setBy("date")}><CalendarDays size={16} /> Date</button>
          </div>
        </div>
        {tab === "filtered" && !!items.length && <p className="sub iv-note"><ListFilter size={16} /> <span>These didn’t look like purchases, so we never open them or charge for them. Restore one and we’ll trust that sender next time.</span></p>}
        {tab === "check" && !!items.length && <p className="sub iv-note"><CircleAlert size={16} /> <span>We read these, but something didn’t add up, like a total we couldn’t find in the email. They stay out of Spending until you open one and confirm or correct it.</span></p>}
        {blank > 0 && (finding || !saidYes()) && <div className="card iv-ask"><span className="mini-icon sm">{finding ? <Spinner size={16} /> : <ReceiptText size={17} />}</span>
          <div className="row-main"><strong role="status">{finding ? "Looking for amounts…" : "See what each one cost"}</strong><span className="row-sub wrap">We open each email once and keep only its printed total. Free, and no AI.</span></div>
          {!finding && <button className="button secondary sm" onClick={() => findAmounts(true)}>Show amounts</button>}</div>}
        <ErrorState error={list.error ?? (gmail.data ? null : gmail.error)} onRetry={gmail.data ? list.reload : gmail.reload} />
        {!list.data && !list.error && !gmail.error && <SkeletonList rows={6} />}
        {list.data && !items.length && <Nothing tab={tab} q={q} onClear={() => setTyped("")} />}
        {tab === "read" && items.some(canFill) && !chosen.length && <p className="sub iv-note"><ColorIcon name="jars" size={20} /> <span>Tick the invoices you want, then fill your jars from all of them at once. Every item on each invoice counts.</span></p>}
        {!!items.length && <>
          {canPick && <div className="iv-all"><Tick on={allOn} some={chosen.length > 0} disabled={!free.length} label={allOn ? "Clear selection" : "Select all"} onChange={() => (allOn ? clear() : pick(free.map(i => i.messageId), true))} />
            <span>{chosen.length ? `${chosen.length.toLocaleString()} selected` : "Select all"}</span><span className="iv-total">{many(items.length, "email")}{by === "sender" ? ` from ${many(groups.length, "sender")}` : ""}</span></div>}
          {by === "date" ? groups.map(g => <section key={g.key} className="iv-month"><h2 className="micro">{g.name}</h2><div className="card list">{g.rows.map(i => row(i, false))}</div></section>)
            : <div className="card list iv-groups">{groups.map(g => <Sender key={g.key} g={g} open={open.has(g.key)} sel={sel} onPick={canPick ? pick : undefined} busy={busy}
                onOpen={() => setOpen(s => { const x = new Set(s); if (!x.delete(g.key)) x.add(g.key); return x; })}
                onHide={tab === "found" ? () => hide(g.rows.map(i => i.messageId), g.name) : undefined}>{g.rows.map(i => row(i, true))}</Sender>)}</div>}
        </>}
        {(before || list.data?.nextBefore) && <div className="iv-pages">
          {before && <button className="button quiet" onClick={() => { setBefore(undefined); clear(); }}>Newest</button>}
          {list.data?.nextBefore && <button className="button quiet" onClick={() => { setBefore(list.data!.nextBefore); clear(); scrollTo({ top: 0 }); }}>Older emails</button>}
        </div>}
        {canPick && chosen.length > 0 ? <div className="iv-bar" role="toolbar" aria-label="With selected">
          <button className="icon-btn sm" aria-label="Clear selection" onClick={clear}><X size={18} /></button>
          <span className="iv-count" role="status">{chosen.length.toLocaleString()}<span> selected</span></span>
          {tab === "found" && <>
            <BarButton label="Hide senders" icon={<EyeOff size={18} />} disabled={busy} onClick={() => hide(chosen)} />
            <BarButton label="Remove" icon={<Trash2 size={18} />} disabled={busy} onClick={() => remove(chosen)} />
            {canRead && <button className="button primary" disabled={busy} onClick={() => setAsk({ kind: "read", ids: chosen })}><ScanText size={18} /> Read {chosen.length.toLocaleString()}</button>}
          </>}
          {tab !== "found" && <BarButton label="Forget" icon={<Trash2 size={18} />} disabled={busy} onClick={() => setForget(chosen)} />}
          {tab === "read" && <button className="button primary" disabled={busy || !toFill.length || toFill.length > FILL_MAX || !!job} title={!toFill.length ? "These are refunds, copies or already matched" : undefined} onClick={() => setFill({ kind: "match", ids: toFill })}><ColorIcon name="jars" size={22} /> {toFill.length > FILL_MAX ? `Up to ${FILL_MAX} at once` : `Fill jars${toFill.length ? ` · ${toFill.length}` : ""}`}</button>}
          {tab === "filtered" && <button className="button primary" disabled={busy} onClick={() => restore(chosen)}>{busy ? <Spinner /> : <RotateCcw size={17} />} Restore</button>}
        </div>
          : canRead && items.length > 0 && <div className="dock sticky"><button className="button primary full" onClick={() => setAsk({ kind: "read", ...(q ? { ids: free.map(i => i.messageId) } : {}) })}><ScanText size={18} /> {q ? `Read these ${free.length}` : `Read all ${(n?.waiting ?? items.length).toLocaleString()}`}</button></div>}
      </div>
    </div>
    <AiSheet scope={ask} title="Read invoices" onClose={() => { setAsk(null); clear(); refreshAll(); }} />
    <AiSheet scope={fill} title="Fill jars from these" onClose={() => { setFill(null); clear(); refreshAll(); }} onReview={() => navigate("/receipts/review")} />
    <Sheet open={!!forget} title={`Forget ${many(forget?.length ?? 0, "email")}?`} onClose={() => setForget(null)}>
      <p className="sub">Their details leave Ownback and your insights, and they won’t come back when you fetch again. The emails stay in your Gmail. This can’t be undone.</p>
      <div className="dock"><button className="button primary full" onClick={() => { const ids = forget!; setForget(null); void act("forget", ids, x => `Forgot ${many(x, "email")}`); }}>Forget them</button>
        <button className="button quiet full" onClick={() => setForget(null)}>Keep them</button></div>
    </Sheet>
  </div>;
}

function BarButton({ label, icon, disabled, onClick }: { label: string; icon: ReactNode; disabled: boolean; onClick: () => void }) {
  return <button className="button quiet iv-act" aria-label={label} title={label} disabled={disabled} onClick={onClick}>{icon}<span>{label}</span></button>;
}

export function Tick({ on, some, label, disabled, onChange }: { on: boolean; some?: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = !on && !!some; }, [on, some]);
  return <label className="iv-tick"><input ref={ref} type="checkbox" className="tick" checked={on} disabled={disabled} aria-label={label} onChange={e => onChange(e.target.checked)} /></label>;
}

function Sender({ g, open, sel, busy, onPick, onOpen, onHide, children }: { g: Group; open: boolean; sel: Set<string>; busy: boolean; onPick?: (ids: string[], on: boolean) => void; onOpen: () => void; onHide?: () => void; children: ReactNode }) {
  const ids = g.rows.filter(i => i.state !== "queued").map(i => i.messageId), on = ids.filter(id => sel.has(id)).length, reading = g.rows.length - ids.length;
  const why = g.rows[0].state === "ignored" ? WHY[g.rows[0].checkReason ?? ""] : null;
  return <div className={`iv-sender ${open ? "open" : ""} ${on ? "picked" : ""}`}>
    <div className="iv-head">
      {onPick && <Tick on={on > 0 && on === ids.length} some={on > 0} disabled={!ids.length} label={`Select all from ${g.name}`} onChange={x => onPick(ids, x)} />}
      <button className="iv-open" aria-expanded={open} onClick={onOpen}>
        <ShopIcon face={g.rows[0]} doc={g.rows[0].docType} />
        <span className="row-main"><span className="row-title">{g.name}</span><span className="row-sub">{reading ? "Reading…" : why ?? fullWhen(g.rows[0].at, g.rows[0].date)}</span></span>
        {g.total && !why && <span className="row-value">{fmtLocal(g.total.amount, g.total.currency)}</span>}
        {g.rows.length > 1 && <span className="chip-count" aria-label={many(g.rows.length, "email")}>{g.rows.length}</span>}<ChevronDown size={18} className="iv-chev" />
      </button>
      {onHide && <button className="icon-btn sm iv-hide" aria-label={`Hide everything from ${g.name}`} title="Hide this sender" disabled={busy} onClick={onHide}><EyeOff size={18} /></button>}
    </div>
    {open && <div className="iv-rows">{children}</div>}
  </div>;
}

/** Unread rows tick when pressed; read ones open. */
function Row({ i, inSender, on, onPick, onOpen }: { i: InvoiceRow; inSender: boolean; on: boolean; onPick?: (on: boolean) => void; onOpen?: () => void }) {
  const refund = i.docType === "refund", reading = i.state === "queued", settled = i.state === "read" || i.state === "check";
  const name = i.shop || "Unknown sender", kind = docName(i.docType);
  const sub = reading ? "Reading…" : i.state === "failed" ? "Couldn’t be read. Try again" : i.state === "ignored" ? WHY[i.checkReason ?? ""] : settled ? i.summary || (i.category && categoryName(i.category)) : inSender ? "" : kind;
  const body = <>
    {reading ? <span className="mini-icon sm"><Spinner size={16} /></span> : !inSender && <ShopIcon face={i} doc={i.docType} />}
    <span className="row-main"><span className="row-title">{inSender ? (settled && i.summary) || kind : name}</span><span className="row-sub">{fullWhen(i.at, i.date)}</span>{sub && !(inSender && sub === i.summary) && <span className="row-sub iv-sub">{sub}</span>}</span>
    {(i.local || i.state === "check") && <span className="row-end">{i.local && <span className="row-value">{refund ? "+" : ""}{fmtLocal(i.local.amount, i.local.currency)}</span>}
      <span className={`row-sub ${i.state === "check" ? "warn-text" : ""}`}>{i.state === "check" ? "Check this" : i.duplicateOf ? "Same order" : i.purchaseId ? "Matched" : refund ? "Refund" : i.amountUsd6 && i.local?.currency !== "USD" ? fmtUsd6(i.amountUsd6) : ""}</span></span>}
  </>;
  return <div className={`iv-row ${on ? "picked" : ""}`}>
    {onPick && <Tick on={on && !reading} disabled={reading} label={`Select ${name}, ${kind}, ${fullWhen(i.at, i.date)}`} onChange={onPick} />}
    {/* The tick beside it already does this for keyboards and screen readers. */}
    {onOpen ? <button className="iv-open" onClick={onOpen}>{body}</button> : <div className="iv-open" onClick={() => { if (!reading) onPick?.(!on); }}>{body}</div>}
    {!onOpen && <a className="icon-btn sm iv-hide" href={`https://mail.google.com/mail/#all/${encodeURIComponent(i.messageId)}`} target="_blank" rel="noreferrer" aria-label="Open in Gmail" title="Open in Gmail"><ExternalLink size={16} /></a>}
  </div>;
}

function Nothing({ tab, q, onClear }: { tab: Tab; q: string; onClear: () => void }) {
  if (q) return <Empty art={<span className="mini-icon"><Search size={20} /></span>} title={`Nothing matches “${q}”`}><button className="button quiet sm" onClick={onClear}>Clear search</button></Empty>;
  const [title, body, done] = ({
    found: ["You’re all caught up", "Fetch again when you’ve bought something new.", true], check: ["Nothing to check", "Everything we read added up.", true],
    read: ["Nothing read yet", "Pick emails under To read and we’ll pull out the details.", false], all: ["No invoices yet", "Fetch from Gmail and they show up here.", false],
    filtered: ["Nothing filtered out", "Newsletters, trades and anything you remove will wait here.", false],
  } as const)[tab];
  return <Empty art={<span className="mini-icon">{done ? <CircleCheck size={20} /> : <Inbox size={20} />}</span>} title={title} body={body} />;
}

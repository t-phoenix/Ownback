"use client";

import { useCallback, useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight, Boxes, Brain, ChartLine, Cloud, Copy, Database, ExternalLink, Fuel, Github, KeyRound, Landmark,
  LayoutGrid, Lock, Mail, Network, PiggyBank, RefreshCw, Repeat, Rocket, Server, Triangle, Zap,
} from "lucide-react";
import { Logo } from "./logo";
import { useApp } from "./app-context";
import { useSession } from "./session-context";
import { Qr } from "./screens/settings";
import { api, ApiError, type AdminCard } from "../lib/api";

const ICONS: Record<string, LucideIcon> = {
  vercel: Triangle, render: Server, neon: Database, privy: KeyRound, og: Brain, gas: Fuel, keeper: Zap,
  fees: PiggyBank, jupiter: ArrowLeftRight, xstocks: ChartLine, kamino: Landmark, circle: Repeat,
  solana: Network, arc: Network, arkiv: Boxes, google: Mail, cloudflare: Cloud, github: Github,
};
const STATUS_LABEL: Record<AdminCard["status"], string> = { up: "Up", warn: "Needs attention", down: "Down", unknown: "Unknown" };
const TIER_LABEL: Record<AdminCard["tier"], string> = { required: "Required to enter the app", partial: "Needed for some features", info: "Info" };

/** Admin desk (docs/14) at /admin and /admin/<service>. Auth is a Privy token checked by the server; anyone else sees Not found. */
export function AdminDesk({ serviceId }: { serviceId?: string }) {
  const { navigate } = useApp();
  const { privyAuthed, privyLogin, privyToken, configured } = useSession();
  const [cards, setCards] = useState<AdminCard[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "notfound" | "error">("idle");
  const [deploying, setDeploying] = useState<"" | "busy" | "done" | "failed">("");

  const load = useCallback(async () => {
    if (!privyToken) return;
    setState("loading");
    try {
      const token = await privyToken();
      if (!token) { setState("notfound"); return; }
      setCards((await api.adminServices(token)).services); setState("idle");
    } catch (e) {
      setState(e instanceof ApiError && e.code === "NOT_FOUND" ? "notfound" : "error");
    }
  }, [privyToken]);
  useEffect(() => { if (privyAuthed) load(); }, [privyAuthed, load]);

  const deploy = async () => {
    if (!privyToken) return;
    setDeploying("busy");
    try { const t = await privyToken(); if (!t) throw new Error(); await api.adminDeploy(t); setDeploying("done"); }
    catch { setDeploying("failed"); }
  };

  if (!configured) return <AdminGate title="Not found" />;
  if (!privyAuthed) return <AdminGate title="Sign in" action={<button className="button primary full lg" onClick={() => privyLogin?.()}><Lock size={18} /> Sign in with Google</button>} />;
  if (state === "notfound") return <AdminGate title="Not found" />;
  if (!cards) return <AdminGate title={state === "error" ? "Couldn't load the desk" : "Loading the desk…"} action={state === "error" ? <button className="button secondary full" onClick={load}><RefreshCw size={16} /> Try again</button> : undefined} />;

  const current = serviceId ? cards.find(c => c.id === serviceId) : undefined;
  const groups = [...new Set(cards.map(c => c.group))];
  const counts = { down: cards.filter(c => c.status === "down").length, warn: cards.filter(c => c.status === "warn").length };

  return <div className="admin">
    <aside className="admin-nav" aria-label="Services">
      <div className="admin-brand"><Logo /><span className="admin-tag">Admin</span></div>
      <button className={`admin-item ${!current ? "active" : ""}`} onClick={() => navigate("/admin")}><LayoutGrid size={18} /><span>Overview</span></button>
      {groups.map(g => <div key={g} className="admin-group">
        <p className="admin-group-label">{g}</p>
        {cards.filter(c => c.group === g).map(c => {
          const Icon = ICONS[c.id] ?? Boxes;
          return <button key={c.id} className={`admin-item ${current?.id === c.id ? "active" : ""}`} aria-current={current?.id === c.id ? "page" : undefined} onClick={() => navigate(`/admin/${c.id}`)}>
            <Icon size={18} /><span>{c.name}</span><i className={`svc-dot ${c.status}`} aria-label={STATUS_LABEL[c.status]} />
          </button>;
        })}
      </div>)}
    </aside>
    <main className="admin-main">
      <header className="admin-head">
        <div>
          <p className="kicker">{current ? current.group : "Ownback services"}</p>
          <h1 className="admin-title">{current ? current.name : "Overview"}</h1>
        </div>
        <button className="button secondary" onClick={load} disabled={state === "loading"}><RefreshCw size={16} className={state === "loading" ? "spin" : ""} /> Refresh</button>
      </header>
      {current
        ? <ServicePage card={current} onDeploy={current.id === "render" ? deploy : undefined} deploying={deploying} />
        : <>
          <p className="admin-summary">{counts.down ? `${counts.down} down` : "Nothing down"} · {counts.warn ? `${counts.warn} need attention` : "no warnings"} · {cards.length} services</p>
          <div className="admin-grid">
            {cards.map(c => {
              const Icon = ICONS[c.id] ?? Boxes;
              return <button key={c.id} className={`card admin-tile ${c.status}`} onClick={() => navigate(`/admin/${c.id}`)}>
                <span className="admin-tile-top"><Icon size={18} /><strong>{c.name}</strong><i className={`svc-dot ${c.status}`} aria-hidden="true" /></span>
                <span className="admin-tile-status">{STATUS_LABEL[c.status]}{c.note ? ` · ${c.note}` : ""}</span>
                {c.metrics[0] && <span className="admin-tile-metric">{c.metrics[0].label}: <b>{c.metrics[0].value}</b></span>}
              </button>;
            })}
          </div>
        </>}
    </main>
  </div>;
}

function ServicePage({ card, onDeploy, deploying }: { card: AdminCard; onDeploy?: () => void; deploying: string }) {
  const [copied, setCopied] = useState(false);
  const copy = (v: string) => { navigator.clipboard?.writeText(v).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {}); };
  return <div className="admin-page">
    <section className="card admin-section">
      <div className="admin-status-row">
        <span className={`admin-badge ${card.status}`}><i className={`svc-dot ${card.status}`} aria-hidden="true" />{STATUS_LABEL[card.status]}</span>
        <span className="admin-tier">{TIER_LABEL[card.tier]}</span>
      </div>
      <p className="admin-what">{card.what}</p>
      {card.note && <p className="admin-note">{card.note}</p>}
    </section>

    {card.metrics.length > 0 && <section className="card admin-section">
      <h2 className="admin-h2">Usage</h2>
      <dl className="admin-metrics">{card.metrics.map(m => <div key={m.label}><dt>{m.label}</dt><dd>{m.value}</dd></div>)}</dl>
    </section>}

    {card.fund && <section className="card admin-section admin-fund">
      <div>
        <h2 className="admin-h2">Top up</h2>
        <p className="admin-muted">Send {card.fund.token} on {card.fund.chain} from your own wallet. The server holds no funding keys.</p>
        <code className="admin-address">{card.fund.address}</code>
        <div className="admin-actions">
          <button className="button secondary" onClick={() => copy(card.fund!.address)}><Copy size={16} /> {copied ? "Copied" : "Copy address"}</button>
          <a className="button primary" href={card.fund.uri}><ExternalLink size={16} /> Open in wallet</a>
        </div>
      </div>
      <Qr value={card.fund.uri} />
    </section>}

    {onDeploy && <section className="card admin-section">
      <h2 className="admin-h2">Deploy</h2>
      <p className="admin-muted">Redeploys the latest main on Render with the deploy hook.</p>
      <div className="admin-actions">
        <button className="button primary" onClick={onDeploy} disabled={deploying === "busy"}><Rocket size={16} /> {deploying === "busy" ? "Starting…" : "Deploy backend now"}</button>
        {deploying === "done" && <span className="admin-ok">Deploy started. Refresh in a few minutes to see the new commit.</span>}
        {deploying === "failed" && <span className="admin-bad">Couldn't start the deploy. Check RENDER_DEPLOY_HOOK on Render.</span>}
      </div>
    </section>}

    <section className="card admin-section">
      <h2 className="admin-h2">Account</h2>
      <dl className="admin-metrics"><div><dt>Account email</dt><dd>{card.accountEmail ?? "Not set (ADMIN_SERVICE_EMAILS)"}</dd></div></dl>
      <div className="admin-actions">
        {card.links.map(l => <a key={l.url} className="button secondary" href={l.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} /> {l.label}</a>)}
      </div>
      {card.access && <p className="admin-muted admin-access">{card.access}</p>}
    </section>
  </div>;
}

function AdminGate({ title, action }: { title: string; action?: React.ReactNode }) {
  return <div className="error-page"><Logo /><h1 className="h-display">{title}</h1>{action}</div>;
}

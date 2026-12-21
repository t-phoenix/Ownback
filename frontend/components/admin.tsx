"use client";

import { useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight, Boxes, Brain, ChartLine, Cloud, Copy, Database, ExternalLink, Fuel, Github, KeyRound, Landmark,
  Gift, LayoutGrid, Lock, Mail, Network, PiggyBank, RefreshCw, Repeat, Rocket, Server, Triangle, Zap,
} from "lucide-react";
import { Logo } from "./logo";
import { useApp } from "./app-context";
import { useSession } from "./session-context";
import { Qr } from "./funds";
import { Skeleton } from "./states";
import { AdminRewards } from "./admin-rewards";
import { useApi } from "../lib/use-api";
import { api, ApiError, type AdminCard, type AdminCell, type AdminDetails } from "../lib/api";

const ICONS: Record<string, LucideIcon> = {
  vercel: Triangle, render: Server, neon: Database, privy: KeyRound, og: Brain, gas: Fuel, keeper: Zap,
  fees: PiggyBank, jupiter: ArrowLeftRight, xstocks: ChartLine, kamino: Landmark, circle: Repeat,
  solana: Network, arc: Network, arkiv: Boxes, google: Mail, cloudflare: Cloud, github: Github,
};
const STATUS_LABEL: Record<AdminCard["status"], string> = { up: "Up", warn: "Needs attention", down: "Down", unknown: "Unknown" };
const TIER_LABEL: Record<AdminCard["tier"], string> = { required: "Required to enter the app", partial: "Needed for some features", info: "Info" };
/** Services with a detail page (charts and tables), matching DETAIL_IDS on the server. */
const HAS_DETAILS = new Set(["render", "neon", "privy", "gas"]);

/**
 * Admin desk (docs/14) at /admin and /admin/<service>. The shell (nav, header) mounts once; moving between
 * services only swaps the page body, and Refresh reloads only the page you're on.
 * Auth is a Privy token checked by the server; anyone else sees Not found.
 */
export function AdminDesk({ serviceId, sub }: { serviceId?: string; sub?: string }) {
  const { navigate } = useApp();
  const { privyAuthed, privyLogin, privyToken, configured } = useSession();
  const fresh = useRef({ list: false, detail: false });
  const token = async () => {
    const t = await privyToken?.();
    if (!t) throw new ApiError("NOT_FOUND", 404);
    return t;
  };
  const list = useApi(privyAuthed ? "admin:services" : null, async () => {
    const f = fresh.current.list; fresh.current.list = false;
    return (await api.adminServices(await token(), f)).services;
  });
  const detailId = serviceId && HAS_DETAILS.has(serviceId) ? serviceId : null;
  const detail = useApi(privyAuthed && detailId ? `admin:detail:${detailId}` : null, async () => {
    const f = fresh.current.detail; fresh.current.detail = false;
    return api.adminDetails(await token(), detailId!, f);
  });
  const [deploying, setDeploying] = useState<"" | "busy" | "done" | "failed">("");
  const [refreshing, setRefreshing] = useState(false);

  if (!configured) return <AdminGate title="Not found" />;
  if (privyAuthed === false) return <AdminGate title="Sign in" action={<button className="button primary full lg" onClick={() => privyLogin?.()}><Lock size={18} /> Sign in with Google</button>} />;
  if (list.error?.code === "NOT_FOUND") return <AdminGate title="Not found" />;

  const cards = list.data;
  const current = serviceId ? cards?.find(c => c.id === serviceId) : undefined;
  const groups = [...new Set((cards ?? []).map(c => c.group))];

  /** Only this page: the overview re-probes every service; a service page re-reads its card and its details. */
  const refresh = async () => {
    setRefreshing(true);
    fresh.current = { list: true, detail: !!detailId };
    await Promise.all([list.reload(), detailId ? detail.reload() : null]);
    setRefreshing(false);
  };
  const deploy = async () => {
    setDeploying("busy");
    try { await api.adminDeploy(await token()); setDeploying("done"); } catch { setDeploying("failed"); }
  };

  return <div className="admin">
    <aside className="admin-nav" aria-label="Services">
      <div className="admin-brand"><Logo /><span className="admin-tag">Admin</span></div>
      <button className={`admin-item ${!serviceId ? "active" : ""}`} onClick={() => navigate("/admin")}><LayoutGrid size={18} /><span>Overview</span></button>
      <button className={`admin-item ${serviceId === "rewards" ? "active" : ""}`} aria-current={serviceId === "rewards" ? "page" : undefined} onClick={() => navigate("/admin/rewards")}><Gift size={18} /><span>Rewards</span></button>
      {!cards && <div className="admin-group" aria-busy="true">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} h={34} r={10} mt={6} />)}</div>}
      {groups.map(g => <div key={g} className="admin-group">
        <p className="admin-group-label">{g}</p>
        {cards!.filter(c => c.group === g).map(c => {
          const Icon = ICONS[c.id] ?? Boxes;
          return <button key={c.id} className={`admin-item ${serviceId === c.id ? "active" : ""}`} aria-current={serviceId === c.id ? "page" : undefined} onClick={() => navigate(`/admin/${c.id}`)}>
            <Icon size={18} /><span>{c.name}</span><i className={`svc-dot ${c.status}`} aria-label={STATUS_LABEL[c.status]} />
          </button>;
        })}
      </div>)}
    </aside>
    {serviceId === "rewards" ? <main className="admin-main"><AdminRewards token={token} ready={!!privyAuthed} tab={sub} /></main> : <main className="admin-main">
      <header className="admin-head">
        <div>
          <p className="kicker">{current ? current.group : serviceId ? "\u00a0" : "Ownback services"}</p>
          <h1 className="admin-title">{current ? current.name : serviceId ? <Skeleton h={34} r={8} /> : "Overview"}</h1>
        </div>
        <button className="button secondary" onClick={refresh} disabled={refreshing || !cards}><RefreshCw size={16} className={refreshing ? "spin" : ""} /> Refresh</button>
      </header>
      {list.error && !cards
        ? <div className="card admin-section"><p className="admin-bad">Couldn't load the desk.</p><button className="button secondary" onClick={list.reload}><RefreshCw size={16} /> Try again</button></div>
        : serviceId
          ? <ServicePage key={serviceId} card={current} details={detailId ? detail : null} onDeploy={serviceId === "render" ? deploy : undefined} deploying={deploying} />
          : <Overview cards={cards} navigate={navigate} />}
    </main>}
  </div>;
}

function Overview({ cards, navigate }: { cards?: AdminCard[]; navigate: (to: string) => void }) {
  if (!cards) return <div className="admin-grid" aria-busy="true">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} h={96} r={16} />)}</div>;
  const counts = { down: cards.filter(c => c.status === "down").length, warn: cards.filter(c => c.status === "warn").length };
  return <>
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
  </>;
}

type DetailState = { data?: AdminDetails; error: ApiError | null; loading: boolean; reload: () => void };

function ServicePage({ card, details, onDeploy, deploying }: { card?: AdminCard; details: DetailState | null; onDeploy?: () => void; deploying: string }) {
  const [copied, setCopied] = useState(false);
  const copy = (v: string) => { navigator.clipboard?.writeText(v).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {}); };
  const d = details?.data;
  return <div className="admin-page">
    {!card ? <Skeleton h={110} r={16} /> : <section className="card admin-section">
      <div className="admin-status-row">
        <span className={`admin-badge ${card.status}`}><i className={`svc-dot ${card.status}`} aria-hidden="true" />{STATUS_LABEL[card.status]}</span>
        <span className="admin-tier">{TIER_LABEL[card.tier]}</span>
      </div>
      <p className="admin-what">{card.what}</p>
      {card.note && <p className="admin-note">{card.note}</p>}
    </section>}

    {card && (card.metrics.length > 0 || (d?.metrics.length ?? 0) > 0) && <section className="card admin-section">
      <h2 className="admin-h2">Usage</h2>
      <dl className="admin-metrics">{[...card.metrics, ...(d?.metrics ?? []).filter(m => !card.metrics.some(x => x.label === m.label))].map(m => <div key={m.label}><dt>{m.label}</dt><dd>{m.value}</dd></div>)}</dl>
    </section>}

    {details && !d && (details.error
      ? <section className="card admin-section"><p className="admin-bad">Couldn't load the details.</p><button className="button secondary" onClick={details.reload}><RefreshCw size={16} /> Try again</button></section>
      : <div aria-busy="true" aria-label="Loading details"><Skeleton h={190} r={16} /><Skeleton h={260} r={16} mt={16} /></div>)}
    {d && d.charts.length > 0 && <div className="admin-charts">{d.charts.map(c => <MiniChart key={c.title} chart={c} />)}</div>}
    {d?.tables.map(t => <DataTable key={t.title} table={t} />)}
    {d?.access && <p className="admin-muted admin-access">{d.access}</p>}

    {card?.fund && <section className="card admin-section admin-fund">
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

    {card && <section className="card admin-section">
      <h2 className="admin-h2">Account</h2>
      <dl className="admin-metrics"><div><dt>Account email</dt><dd>{card.accountEmail ?? "Not set (ADMIN_SERVICE_EMAILS)"}</dd></div></dl>
      <div className="admin-actions">
        {card.links.map(l => <a key={l.url} className="button secondary" href={l.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} /> {l.label}</a>)}
      </div>
      {card.access && <p className="admin-muted admin-access">{card.access}</p>}
    </section>}
  </div>;
}

const fmt = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : Math.abs(v) >= 1 ? v.toFixed(1) : v === 0 ? "0" : v.toPrecision(2));
const label = (t: string) => (t.length === 10 ? new Date(t + "T00:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }) : new Date(t).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }));

/** One series, one colour: bars for counts, a line for levels. Hover a point to read it. */
function MiniChart({ chart }: { chart: AdminDetails["charts"][number] }) {
  const [hover, setHover] = useState<number | null>(null);
  const pts = chart.points;
  const W = 600, H = 150, max = Math.max(...pts.map(p => p.v), 0) || 1;
  const x = (i: number) => (pts.length <= 1 ? W / 2 : (i / (pts.length - 1)) * W);
  const y = (v: number) => H - (v / max) * (H - 6);
  const bw = Math.max(2, W / Math.max(pts.length, 1) - 3);
  const shown = hover !== null ? pts[hover] : pts.at(-1);
  const total = pts.reduce((s, p) => s + p.v, 0);
  return <figure className="card admin-chart">
    <figcaption>
      <span className="admin-chart-title">{chart.title}</span>
      <span className="admin-chart-read" aria-live="polite">{shown ? <>{label(shown.t)}: <b>{fmt(shown.v)}</b> {chart.unit}</> : "No data"}{chart.kind === "bar" && pts.length > 0 && hover === null ? <> · total <b>{fmt(total)}</b></> : null}</span>
    </figcaption>
    {pts.length === 0 ? <p className="admin-muted">No data yet.</p> :
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="admin-chart-svg" role="img" aria-label={`${chart.title}. Highest ${fmt(max)} ${chart.unit}.`} onMouseLeave={() => setHover(null)}>
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} className="admin-chart-base" />
        {chart.kind === "bar"
          ? pts.map((p, i) => <rect key={p.t} x={(i * W) / pts.length + 1.5} width={bw} y={y(p.v)} height={Math.max(0, H - y(p.v))} rx="2" className={`admin-chart-bar ${hover === i ? "on" : ""}`} />)
          : <>
            <path d={`M0,${H} ${pts.map((p, i) => `L${x(i)},${y(p.v)}`).join(" ")} L${W},${H} Z`} className="admin-chart-area" />
            <polyline points={pts.map((p, i) => `${x(i)},${y(p.v)}`).join(" ")} className="admin-chart-line" vectorEffect="non-scaling-stroke" />
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className="admin-chart-cross" vectorEffect="non-scaling-stroke" />}
          </>}
        {/* Hit targets wider than the marks. */}
        {pts.map((p, i) => <rect key={`h${p.t}`} x={(i * W) / pts.length} width={W / pts.length} y="0" height={H} fill="transparent" onMouseEnter={() => setHover(i)}><title>{`${label(p.t)}: ${fmt(p.v)} ${chart.unit}`}</title></rect>)}
      </svg>}
    {pts.length > 0 && <div className="admin-chart-axis"><span>{label(pts[0].t)}</span><span>max {fmt(max)}</span><span>{label(pts.at(-1)!.t)}</span></div>}
  </figure>;
}

const PAGE = 25;
function DataTable({ table }: { table: AdminDetails["tables"][number] }) {
  const [n, setN] = useState(PAGE);
  const cell = (c: AdminCell) => (typeof c === "string" ? c : <a href={c.url} target="_blank" rel="noreferrer noopener">{c.text}</a>);
  return <section className="card admin-section">
    <h2 className="admin-h2">{table.title} <span className="admin-count">{table.rows.length}</span></h2>
    {table.rows.length === 0 ? <p className="admin-muted">Nothing yet.</p> : <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr>{table.columns.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{table.rows.slice(0, n).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{cell(c)}</td>)}</tr>)}</tbody>
      </table>
    </div>}
    {table.rows.length > n && <button className="button secondary" onClick={() => setN(n + PAGE * 4)}>Show more ({table.rows.length - n} left)</button>}
    {table.note && <p className="admin-muted admin-access">{table.note}</p>}
  </section>;
}

function AdminGate({ title, action }: { title: string; action?: React.ReactNode }) {
  return <div className="error-page"><Logo /><h1 className="h-display">{title}</h1>{action}</div>;
}

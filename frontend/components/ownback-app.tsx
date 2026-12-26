"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Plus, RefreshCw, Upload } from "lucide-react";
import { RewardsSideCard } from "./rewards-card";
import { ColorIcon, type IconName } from "./color-icon";
import { Logo } from "./logo";
import { App, type Navigate } from "./app-context";
import { haptic } from "./ui";
import { useSession } from "./session-context";
import { refreshAll } from "../lib/use-api";
import { marketsOn } from "../lib/flags";
import { replaces } from "../lib/nav";
import { applyTheme, readTheme } from "../lib/theme";
import { FundsSheet, type FundsChain } from "./funds";

/** Privy stays out of the SSR/preload graph so next dev does not hold the whole WalletConnect tree at boot. */
const SessionProvider = dynamic(
  () => import("./session").then((m) => m.SessionProvider),
  { ssr: false },
);
import { Home, Activity } from "./screens/home";
import { Holdings, Holding } from "./screens/holdings";
import { Borrow, LoanPage } from "./screens/loans";
import { Loans } from "./screens/lending";
import { AddSheet, Reading, ReadError, TypeIt, Confirm, Saved, startRead } from "./screens/add";
import { Jars, BuyReview, BuyDone, SellReview, SellDone } from "./screens/buy";
import { Receipts } from "./screens/receipts";
import { GmailFinish, InvoiceDetail } from "./screens/gmail";
import { Invoices } from "./screens/invoice-list";
import { Credit } from "./screens/credit";
import { Insights } from "./screens/insights";
import { ReviewPurchases } from "./screens/review";
import { Settings } from "./screens/settings";
import { Rewards } from "./screens/rewards";
import { saveRef } from "../lib/rewards";
import { DeleteWallet, Send } from "./screens/wallet";
import { SignIn, Rules } from "./screens/onboarding";
import { AdminDesk } from "./admin";
import { ScreenBoundary } from "./states";

/* Markets loads its own chunk (chart library included) only when opened. */
const Markets = dynamic(() => import("./screens/markets").then(m => m.Markets), { ssr: false, loading: () => <div className="page" aria-busy="true" /> });
const MarketAsset = dynamic(() => import("./screens/markets").then(m => m.MarketAsset), { ssr: false, loading: () => <div className="page" aria-busy="true" /> });

/* D34 · Phone: 4 tabs + centred Add. Markets, Activity and Settings live in screen headers on phone. */
const tabs: { path: string; label: string; icon: IconName; key: string; add?: boolean }[] = [
  { path: "/", label: "Home", icon: "home", key: "H" },
  { path: "/holdings", label: "Holdings", icon: "holdings", key: "O" },
  { path: "/add", label: "Add", icon: "add", key: "A", add: true },
  { path: "/receipts", label: "Purchases", icon: "receipts", key: "P" },
  { path: "/jars", label: "Jars", icon: "jars", key: "J" },
];
const tabPaths = tabs.filter(t => !t.add).map(t => t.path); // Add is a window over the screen, not a page
/* D34 · Laptop sidebar: Markets after Jars, before Settings. */
const sideItems = [
  ...tabs.filter(t => !t.add),
  ...(marketsOn ? [{ path: "/markets", label: "Markets", icon: "markets" as const, key: "M" }] : []),
  { path: "/loans", label: "Loans", icon: "borrow" as const, key: "L" },
  { path: "/rewards", label: "Rewards", icon: "rewards" as const, key: "W" },
  { path: "/settings", label: "Settings", icon: "settings" as const, key: "S" },
  { path: "/activity", label: "Activity", icon: "activity" as const, key: "N" },
];

export function OwnbackApp({ initialPath = "/" }: { initialPath?: string }) {
  return <SessionProvider><Shell initialPath={initialPath} /></SessionProvider>;
}

/** How many in-app screens sit behind this one (0 = opened directly). Kept in history.state, so it survives a reload. */
const depth = () => (history.state as { i?: number } | null)?.i ?? 0;

/** Exported for /shots/app, which runs the real shell on sample data. */
export function Shell({ initialPath }: { initialPath: string }) {
  const { me } = useSession();
  const [path, setPath] = useState(initialPath);
  const [dir, setDir] = useState<"fwd" | "back" | "left" | "right">("fwd");
  const [funds, setFunds] = useState<FundsChain | null>(null);
  const [adding, setAdding] = useState(false);
  const at = useRef(0); // this screen's place in the in-app history
  const [toast, setToast] = useState<{ id: number; text: string; action?: { label: string; run: () => void } } | null>(null);
  const [dropping, setDropping] = useState(false);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => { at.current = depth(); setPath(window.location.pathname + window.location.search); }, []);
  useEffect(() => {
    const onPop = () => { const i = depth(); setDir(i >= at.current ? "fwd" : "back"); at.current = i; setFunds(null); setAdding(false); setPath(window.location.pathname + window.location.search); };
    addEventListener("popstate", onPop); return () => removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => applyTheme(readTheme()), []);

  const navigate: Navigate = useCallback((next, opts) => {
    // Add funds is a sheet over whatever screen you're on, never a page of its own.
    if (next.split("?")[0] === "/funds") { setFunds(next.includes("chain=solana") ? "solana" : "arc"); return; }
    if (next.split("?")[0] === "/add") { setAdding(true); return; }
    const here = window.location.pathname + window.location.search;
    if (next === here) { setAdding(false); return; }
    const from = tabPaths.indexOf(window.location.pathname), to = tabPaths.indexOf(next.split("?")[0]);
    setDir(opts?.dir ?? (from > -1 && to > -1 ? (to > from ? "left" : "right") : "fwd"));
    if (replaces(here, next)) history.replaceState({ i: depth() }, "", next);
    else { at.current = depth() + 1; history.pushState({ i: at.current }, "", next); }
    setFunds(null); setAdding(false); setPath(next);
    scrollTo({ top: 0 });
  }, []);
  const back = useCallback((fallback: string) => {
    if (depth() > 0) { history.back(); return; }
    setDir("back"); history.replaceState({ i: 0 }, "", fallback); setPath(fallback); scrollTo({ top: 0 });
  }, []);
  const closeFunds = useCallback(() => setFunds(null), []);
  const closeAdd = useCallback(() => setAdding(false), []);
  const notify = useCallback((text: string, action?: { label: string; run: () => void }) => {
    clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text, action });
    toastTimer.current = setTimeout(() => setToast(null), action ? 7000 : 2400);
  }, []);
  const ctx = useMemo(() => ({ navigate, back, notify, path }), [navigate, back, notify, path]);

  const [route, query] = path.split("?");
  const isTab = tabPaths.includes(route);
  const isAdmin = route === "/admin" || route.startsWith("/admin/");
  const isBare = route === "/signin" || route.startsWith("/onboarding") || isAdmin;

  /* Session gate: signed out → Sign in; signed in on Sign in → rules (first time) or Home. */
  useEffect(() => {
    if (route.startsWith("/r/")) { saveRef(route.slice(3)); history.replaceState({ i: depth() }, "", "/"); setPath("/"); return; } // an invite link
    if (me === undefined || isAdmin) return; // the desk has its own auth and works while the DB is down
    if (me === null && route !== "/signin") { history.replaceState({ i: depth() }, "", "/signin"); setPath("/signin"); }
    if (!me) return;
    // Rules are set once; after that they live in Settings. Onboarded users never see the rules screen again.
    const to = !me.onboarded ? (route === "/onboarding/rules" ? null : "/onboarding/rules")
      : route === "/signin" || route === "/onboarding/rules" || route === "/funds" || route === "/add" ? "/" : null;
    if (to && route === "/add") setAdding(true);
    if (to && route === "/funds") setFunds("arc"); // old links to the page open the sheet over Home
    if (to) { history.replaceState({ i: depth() }, "", to); setPath(to); }
  }, [me, route, isAdmin]);

  /* Desktop: single-key shortcuts. Reaching for the keyboard is faster than the mouse for regulars. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || t.closest("input, textarea, select, [contenteditable]")) return;
      const map: Record<string, string> = { h: "/", o: "/holdings", a: "/add", r: "/receipts", p: "/receipts", s: "/settings", j: "/jars", n: "/activity", ...(marketsOn ? { m: "/markets" } : {}), ...(me?.rewards ? { w: "/rewards" } : {}), ...(me?.loans ? { l: "/loans" } : {}) };
      const to = map[e.key.toLowerCase()];
      if (to) { e.preventDefault(); navigate(to); }
    };
    addEventListener("keydown", onKey); return () => removeEventListener("keydown", onKey);
  }, [navigate, me?.rewards]);

  /* Desktop: drop a receipt file anywhere, or paste a screenshot. The file is never stored by us. */
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; depth++; setDropping(true); };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) setDropping(false); };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return; e.preventDefault(); depth = 0; setDropping(false);
      const f = e.dataTransfer?.files[0];
      if (f && f.type.startsWith("image/")) startRead({ kind: "image", file: f, name: f.name }, navigate);
    };
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea")) return;
      const item = Array.from(e.clipboardData?.items ?? []).find(i => i.type.startsWith("image/"));
      const f = item?.getAsFile();
      if (f) { e.preventDefault(); startRead({ kind: "image", file: f, name: f.name || "screenshot.png" }, navigate); }
    };
    addEventListener("dragenter", enter); addEventListener("dragleave", leave); addEventListener("dragover", over); addEventListener("drop", drop); addEventListener("paste", paste);
    return () => { removeEventListener("dragenter", enter); removeEventListener("dragleave", leave); removeEventListener("dragover", over); removeEventListener("drop", drop); removeEventListener("paste", paste); };
  }, [navigate]);

  /* Phone: swipe sideways between tabs, pull down to refresh. */
  const touch = useRef<{ x: number; y: number; axis: "x" | "y" | null; ok: boolean } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    const blocked = !!(e.target as HTMLElement).closest("[data-noswipe], input, .h-scroll, .sheet, .slide-confirm");
    touch.current = { x: t.clientX, y: t.clientY, axis: null, ok: isTab && !blocked };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const s = touch.current; if (!s || !s.ok) return;
    const t = e.touches[0]; const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (!s.axis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) s.axis = Math.abs(dx) > Math.abs(dy) * 1.4 ? "x" : "y";
    if (s.axis === "y" && dy > 0 && window.scrollY <= 0 && !refreshing) setPull(Math.min(110, dy * 0.5));
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touch.current; touch.current = null; if (!s || !s.ok) return;
    const t = e.changedTouches[0]; const dx = t.clientX - s.x;
    if (s.axis === "x" && Math.abs(dx) > 80) {
      const i = tabPaths.indexOf(route); const ni = dx < 0 ? i + 1 : i - 1;
      if (ni >= 0 && ni < tabPaths.length) { haptic(6); navigate(tabPaths[ni]); }
    }
    if (pull > 64) {
      haptic([6, 30, 6]); setRefreshing(true); setPull(56);
      refreshAll();
      setTimeout(() => { setRefreshing(false); setPull(0); notify("Updated just now"); }, 700);
    } else if (!refreshing) setPull(0);
  };

  const seg = route.split("/").filter(Boolean);
  let screen: React.ReactNode;
  // The landing renders on the server too, so crawlers and slow phones see real content, not a spinner.
  if (isAdmin) screen = <AdminDesk serviceId={seg[1]} sub={seg[2]} />;
  else if (me === undefined && route === "/signin") screen = <SignIn />;
  else if (me === undefined) screen = <div className="splash" aria-busy="true"><Logo /></div>;
  else if (route === "/signin" || me === null) screen = <SignIn />;
  else if (route === "/onboarding/rules") screen = <Rules />;
  else if (route === "/send") screen = <Send asset={new URLSearchParams(query ?? "").get("asset") ?? undefined} />;
  else if (route === "/wallet/delete") screen = <DeleteWallet />;
  else if (route === "/activity") screen = <Activity />;
  else if (route === "/add/reading") screen = <Reading />;
  else if (route === "/add/error") screen = <ReadError />;
  else if (route === "/add/type") screen = <TypeIt />;
  else if (seg[0] === "add" && seg[1] && seg[2] === "saved") screen = <Saved id={seg[1]} />;
  else if (seg[0] === "add" && seg[1]) screen = <Confirm id={seg[1]} />;
  else if (route === "/jars") screen = <Jars />;
  else if (marketsOn && route === "/markets") screen = <Markets />;
  else if (marketsOn && seg[0] === "markets" && seg[1]) { const q = new URLSearchParams(query ?? ""); const t = q.get("trade"); screen = <MarketAsset id={decodeURIComponent(seg[1])} trade={t === "buy" || t === "sell" ? t : undefined} trades={q.get("trades") === "1"} />; }
  else if (route === "/buy/review") { const q = new URLSearchParams(query ?? ""); screen = <BuyReview all={q.has("all")} assetId={q.get("asset") ?? undefined} amountUsd6={q.get("amount") ?? undefined} />; }
  else if (seg[0] === "buy" && seg[1]) screen = <BuyDone batchId={seg[1]} />;
  else if (seg[0] === "sell" && seg[1] === "review" && seg[2]) screen = marketsOn ? <MarketAsset id={decodeURIComponent(seg[2])} trade="sell" /> : <SellReview assetId={decodeURIComponent(seg[2])} />;
  else if (seg[0] === "sell" && seg[1]) screen = <SellDone sellId={seg[1]} />;
  else if (route === "/borrow") { const q = new URLSearchParams(query ?? ""); screen = <Borrow assets={(q.get("asset") ?? "").split(",").filter(Boolean)} venue={q.get("venue") ?? undefined} loanId={q.get("loan") ?? undefined} />; }
  else if (seg[0] === "loans" && seg[1]) screen = <LoanPage loanId={seg[1]} start={new URLSearchParams(query ?? "").get("do") ?? undefined} />;
  else if (route === "/loans" && me.loans) screen = <Loans />;
  else if (seg[0] === "holdings" && seg[1]) screen = <Holding id={decodeURIComponent(seg[1])} />;
  else if (route === "/holdings") screen = <Holdings />;
  else if (route === "/receipts") screen = <Receipts />;
  else if (route === "/receipts/review") screen = <ReviewPurchases />;
  else if (route === "/gmail/finish") screen = <GmailFinish />;
  else if (seg[0] === "invoices" && seg[1]) screen = <InvoiceDetail id={decodeURIComponent(seg[1])} />;
  else if (route === "/invoices") screen = <Invoices />;
  else if (route === "/insights") screen = <Insights />;
  else if (route === "/credit") screen = <Credit />;
  else if (route === "/rewards" && me.rewards) screen = <Rewards />;
  else if (route === "/settings") screen = <Settings />;
  else screen = <Home />;

  const bare = isBare || !me;
  return <App.Provider value={ctx}>
    <div className={`shell ${bare ? "bare" : ""} ${isTab && me ? "has-tabs" : ""}`}>
      {!bare && <Sidebar path={route} navigate={navigate} rewards={!!me?.rewards} loans={!!me?.loans} />}
      <main className="stage" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
        {isTab && <div className={`ptr ${refreshing ? "spin" : ""}`} style={{ height: pull, opacity: Math.min(1, pull / 60) }} aria-hidden="true"><RefreshCw size={18} style={{ transform: `rotate(${pull * 3}deg)` }} /></div>}
        {/* The admin desk keeps one mount across its pages: only the page body reloads. */}
        <div key={isAdmin ? "admin" : path} className={`screen ${isAdmin ? "" : `enter-${dir}`}`}>
          <ScreenBoundary resetKey={isAdmin ? "admin" : path}>{screen}</ScreenBoundary>
        </div>
      </main>
      {isTab && me && <TabBar path={route} navigate={navigate} />}
      {me && <FundsSheet chain={funds} onClose={closeFunds} />}
      {me && <AddSheet open={adding} onClose={closeAdd} />}
      {toast && <div key={toast.id} className="toast" role="status">{toast.text}{toast.action && <button onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}</div>}
      {dropping && <div className="drop-veil" aria-hidden="true"><div className="drop-card"><Upload size={28} /><strong>Drop your receipt</strong><span>Read by a private AI model on 0G. The photo is deleted after reading.</span></div></div>}
    </div>
  </App.Provider>;
}

function TabBar({ path, navigate }: { path: string; navigate: Navigate }) {
  return <nav className="tabbar" aria-label="Main navigation">
    {tabs.map(({ path: p, label, icon, add }) => {
      const active = path === p;
      return <button key={p} className={`tab ${active ? "active" : ""} ${add ? "tab-add" : ""}`} aria-current={active ? "page" : undefined}
        onClick={() => { haptic(5); navigate(p); }}>
        {add ? <span className="tab-add-disc"><Plus size={24} strokeWidth={2.4} /></span> : <ColorIcon name={icon} size={27} />}
        <span className="tab-label">{label}</span>
      </button>;
    })}
  </nav>;
}

function Sidebar({ path, navigate, rewards, loans }: { path: string; navigate: Navigate; rewards: boolean; loans: boolean }) {
  return <aside className="sidebar" aria-label="Main navigation">
    <button className="sidebar-logo" onClick={() => navigate("/")} aria-label="Ownback home"><Logo /></button>
    <button className="button primary full sidebar-add" onClick={() => navigate("/add")}><Plus size={18} strokeWidth={2.4} /> Add a purchase <kbd>A</kbd></button>
    <button className="button secondary full sidebar-funds" onClick={() => navigate("/funds")}><ColorIcon name="funds" size={22} /> Add funds</button>
    <nav className="side-nav">
      {sideItems.filter(i => (rewards || i.path !== "/rewards") && (loans || i.path !== "/loans")).map(({ path: p, label, icon, key }) => {
        const active = p === "/" ? path === "/" : path.startsWith(p) || p === "/loans" && path === "/borrow" || p === "/receipts" && /^\/(add|invoices|insights)/.test(path);
        return <button key={p} className={`side-item ${active ? "active" : ""}`} aria-current={active ? "page" : undefined} onClick={() => navigate(p)}>
          <ColorIcon name={icon} size={27} /><span>{label}</span><kbd>{key}</kbd>
        </button>;
      })}
    </nav>
    {rewards && <RewardsSideCard />}
    <p className="side-foot">Drop a receipt anywhere, or paste a screenshot.</p>
  </aside>;
}

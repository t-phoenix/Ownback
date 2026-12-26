"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { ColorIcon } from "./color-icon";
import { Shell } from "./ownback-app";
import { App } from "./app-context";
import { MockSessionProvider } from "./session-context";
import { Activity, Home } from "./screens/home";
import { Holdings } from "./screens/holdings";
import { AddSheet, Confirm, TypeIt } from "./screens/add";
import { Receipts } from "./screens/receipts";
import { Settings } from "./screens/settings";
import { Rewards } from "./screens/rewards";
import { DeleteWallet, Send } from "./screens/wallet";
import { Jars, BuyReview, BuyDone } from "./screens/buy";
import { SignIn } from "./screens/onboarding";
import { Markets, MarketAsset } from "./screens/markets";
import { Borrow, LoanPage } from "./screens/loans";
import { Loans } from "./screens/lending";
import { InvoiceDetail } from "./screens/gmail";
import { Invoices } from "./screens/invoice-list";
import { Insights } from "./screens/insights";
import { ReviewPurchases } from "./screens/review";
import { Credit } from "./screens/credit";
import { installShotApi } from "../lib/install-shot-api";
import { AdminDesk } from "./admin";
import { me, SHOT_IDS, type ShotScreen } from "../lib/shot-fixtures";

const tabs = [
  { path: "/", label: "Home", icon: "home" as const },
  { path: "/holdings", label: "Holdings", icon: "holdings" as const },
  { path: "/add", label: "Add", icon: "add" as const, add: true },
  { path: "/receipts", label: "Purchases", icon: "receipts" as const },
  { path: "/jars", label: "Jars", icon: "jars" as const },
];

const meta: Record<ShotScreen, { path: string; tab?: string; bare?: boolean }> = {
  signin: { path: "/signin", bare: true },
  home: { path: "/", tab: "/" },
  confirm: { path: `/add/${SHOT_IDS.purchase}` },
  jars: { path: "/jars", tab: "/jars" },
  "buy-review": { path: "/buy/review" },
  "buy-done": { path: `/buy/${SHOT_IDS.batch}` },
  holdings: { path: "/holdings", tab: "/holdings" },
  receipts: { path: "/receipts", tab: "/receipts" },
  settings: { path: "/settings" },
  "type-it": { path: "/add/type" },
  markets: { path: "/markets" },
  "market-asset": { path: "/markets/co:apple" },
  "markets-wide": { path: "/markets" },
  "market-asset-wide": { path: "/markets/co:apple" },
  "confirm-wide": { path: `/add/${SHOT_IDS.purchase}` },
  "jars-wide": { path: "/jars", tab: "/jars" },
  send: { path: "/send" },
  "send-asset": { path: "/send?asset=co:apple" },
  "delete-wallet": { path: "/wallet/delete" },
  borrow: { path: "/borrow?asset=co:nvidia" },
  "borrow-mix": { path: "/borrow?asset=co:nvidia,co:apple" },
  loans: { path: "/loans" },
  "loans-wide": { path: "/loans" },
  loan: { path: "/loans/loan-nvda" },
  "loan-wide": { path: "/loans/loan-nvda" },
  activity: { path: "/activity" },
  "holdings-wide": { path: "/holdings", tab: "/holdings" },
  "settings-wide": { path: "/settings" },
  app: { path: "/" },
  "admin-wide": { path: "/admin", bare: true },
  "admin-service-wide": { path: "/admin/gas", bare: true },
  rewards: { path: "/rewards" },
  "rewards-wide": { path: "/rewards" },
  "admin-rewards-wide": { path: "/admin/rewards", bare: true },
  "admin-pool-wide": { path: "/admin/rewards/pool", bare: true },
  invoices: { path: "/invoices" },
  "invoices-wide": { path: "/invoices" },
  invoice: { path: "/invoices/i4" },
  insights: { path: "/insights" },
  "insights-wide": { path: "/insights" },
  credit: { path: "/credit" },
  "receipts-wide": { path: "/receipts" }, review: { path: "/receipts/review" }, "review-wide": { path: "/receipts/review" }, add: { path: "/", tab: "/" }, "add-wide": { path: "/" }, "invoices-read": { path: "/invoices" },
};

installShotApi();

export function ShotsApp({ screen }: { screen: ShotScreen }) {
  const [ready, setReady] = useState(false);
  const cfg = meta[screen];
  const navigate = () => {};
  const ctx = useMemo(() => ({ navigate, back: navigate, notify: () => {}, path: cfg.path }), [cfg.path]);

  useEffect(() => {
    if (screen !== "app") document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light"; // ?theme=dark|green to check the others
    // Let CountUp / fonts settle before Playwright snaps.
    const t = setTimeout(() => setReady(true), 600);
    return () => clearTimeout(t);
  }, [screen]);

  let body: React.ReactNode;
  if (screen === "signin") body = <SignIn />;
  else if (screen === "home") body = <Home />;
  else if (screen === "confirm" || screen === "confirm-wide") body = <Confirm id={SHOT_IDS.purchase} />;
  else if (screen === "jars" || screen === "jars-wide") body = <Jars />;
  else if (screen === "buy-review") body = <BuyReview />;
  else if (screen === "activity") body = <Activity />;
  else if (screen === "holdings" || screen === "holdings-wide") body = <Holdings />;
  else if (screen === "receipts" || screen === "receipts-wide") body = <Receipts />;
  else if (screen === "settings" || screen === "settings-wide") body = <Settings />;
  else if (screen === "send") body = <Send />;
  else if (screen === "send-asset") body = <Send asset="co:apple" />;
  else if (screen === "delete-wallet") body = <DeleteWallet />;
  else if (screen === "borrow") body = <Borrow assets={["co:nvidia"]} />;
  else if (screen === "borrow-mix") body = <Borrow assets={["co:nvidia", "co:apple"]} />;
  else if (screen === "loans" || screen === "loans-wide") body = <Loans />;
  else if (screen === "loan" || screen === "loan-wide") body = <LoanPage loanId="loan-nvda" />;
  else if (screen === "type-it") body = <TypeIt />;
  else if (screen === "markets" || screen === "markets-wide") body = <Markets />;
  else if (screen === "market-asset" || screen === "market-asset-wide") body = <MarketAsset id="co:apple" />;
  else if (screen === "admin-wide") body = <AdminDesk />;
  else if (screen === "rewards" || screen === "rewards-wide") body = <Rewards />;
  else if (screen === "admin-rewards-wide") body = <AdminDesk serviceId="rewards" />;
  else if (screen === "admin-pool-wide") body = <AdminDesk serviceId="rewards" sub="pool" />;
  else if (screen === "invoices" || screen === "invoices-wide" || screen === "invoices-read") body = <Invoices />;
  else if (screen === "invoice") body = <InvoiceDetail id="i4" />;
  else if (screen === "insights" || screen === "insights-wide") body = <Insights />;
  else if (screen === "credit") body = <Credit />;
  else if (screen === "review" || screen === "review-wide") body = <ReviewPurchases />;
  else if (screen === "add" || screen === "add-wide") body = <><Home /><AddSheet open={ready} onClose={() => {}} /></>;
  else if (screen === "admin-service-wide") body = <AdminDesk serviceId="gas" />;
  else body = <BuyDone batchId={SHOT_IDS.batch} />;

  const showTabs = !!cfg.tab;
  if (screen === "app") return <MockSessionProvider me={me}><Shell initialPath="/" /></MockSessionProvider>;

  return <MockSessionProvider me={cfg.bare ? null : me} admin={screen.startsWith("admin")}>
    <App.Provider value={ctx}>
      <div className="shots-stage" data-shot-ready={ready ? "1" : "0"}>
        <div className={screen.endsWith("-wide") ? "shots-wide" : "shots-phone"} data-shot={screen}>
          <div className="shots-notch" aria-hidden="true" />
          <div className={`shell ${cfg.bare ? "bare" : ""} ${showTabs ? "has-tabs" : ""}`}>
            <main className="stage"><div className="screen">{body}</div></main>
            {showTabs && <nav className="tabbar" aria-hidden="true">
              {tabs.map(({ path, label, icon, add }) => {
                const active = cfg.tab === path;
                return <button key={path} className={`tab ${active ? "active" : ""} ${add ? "tab-add" : ""}`} tabIndex={-1}>
                  {add ? <span className="tab-add-disc"><Plus size={24} strokeWidth={2.4} /></span> : <ColorIcon name={icon} size={27} />}
                  <span className="tab-label">{label}</span>
                </button>;
              })}
            </nav>}
          </div>
        </div>
        <p className="shots-caption">{labelFor(screen)}</p>
      </div>
    </App.Provider>
  </MockSessionProvider>;
}

function labelFor(s: ShotScreen) {
  return ({
    signin: "1 · Sign in",
    home: "2 · Home — vault and jars",
    confirm: "3 · Confirm — receipt becomes ownership",
    jars: "4 · Jars — dollars waiting on Arc",
    "buy-review": "5 · Buy review — you approve",
    "buy-done": "6 · Buy done — shares in your wallet",
    holdings: "7 · Holdings — what you own",
    receipts: "8 · Purchases — everything you added",
    settings: "9 · Settings — your rules",
    "type-it": "10 · Type it — add a purchase by hand",
    markets: "11 · Markets — buy and sell directly",
    "market-asset": "12 · Asset — chart, position, trade",
    "markets-wide": "13 · Markets on laptop — table and preview",
    "market-asset-wide": "14 · Asset on laptop — trade panel inline",
    "confirm-wide": "15 · Confirm on laptop — set your amounts",
    "jars-wide": "16 · Jars on laptop — brand jars",
    send: "17 · Send — to any wallet",
    "send-asset": "17b · Send from a holding — that asset only",
    "delete-wallet": "18 · Delete wallet — send everything out",
    borrow: "19 · Borrow — USDC against your stock",
    "borrow-mix": "19b · Borrow — several stocks on one Kamino loan",
    loans: "19c · Loans — positions, rates, history",
    "loans-wide": "19d · Loans on laptop",
    loan: "20 · Loan — owed, health, repay",
    "loan-wide": "20b · Loan on laptop",
    activity: "22 · Activity — everything that happened",
    "holdings-wide": "7b · Holdings on laptop",
    "settings-wide": "9b · Settings on laptop",
    app: "The whole app on sample data",
    "admin-wide": "21 · Admin desk — every service",
    rewards: "23 · Rewards — points and USDC",
    "rewards-wide": "23b · Rewards on laptop",
    "admin-rewards-wide": "24 · Admin desk — rewards",
    "admin-pool-wide": "25 · Admin desk — rewards pool",
    invoices: "26 · From Gmail — orders and invoices",
    "invoices-wide": "26b · Invoices on laptop",
    invoice: "27 · Invoice — what we kept",
    insights: "28 · Spending — where your money went",
    "insights-wide": "28b · Insights on laptop",
    credit: "29 · AI credit",
    "receipts-wide": "8b · Purchases on laptop", review: "30 · Review — many purchases, one OK", "review-wide": "30b · Review on laptop", add: "31 · Add a purchase", "add-wide": "31b · Add on laptop", "invoices-read": "26c · Invoices already read",
    "admin-service-wide": "21b · Admin desk — gas wallet top-up",
  } as const)[s];
}

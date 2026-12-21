"use client";

import { IssuerTag } from "../venue-tags";
import { useCallback, useState } from "react";
import { Check, ChevronRight, Copy, ExternalLink, Eye, EyeOff, Lock, Share2 } from "lucide-react";
import { useApp } from "../app-context";
import { Logo } from "../logo";
import { Creative, Money, Monogram, PriceTag, Tilt } from "../ui";
import { Empty, ErrorState, Skeleton, SkeletonList } from "../states";
import { api, type HoldingRow as Row } from "../../lib/api";
import { AssetActions, AssetSheet, holdingName } from "../asset-actions";
import { useApi } from "../../lib/use-api";
import { assetName, toneFor } from "../../lib/assets";
import { centsOf, fmtUsd6, pct } from "../../lib/money";
import { FlowHead } from "./home";
import { HeaderActions } from "../header-actions";
import { marketsOn } from "../../lib/flags";
import { BorrowCard, LoansSection } from "./loans";

const MONEY = ["stablecoins", "crypto"];
const sectionTitle: Record<string, string> = { stocksCommodities: "What you own", stablecoins: "Your dollars", makers: "Makers", behind: "Behind the product", commodities: "Materials", index: "Index", crypto: "Crypto" };

export function HoldingRow({ h, onOpen }: { h: Row; onOpen: (h: Row) => void }) {
  const isUsd = h.assetId === "usdc" || h.assetId === "usdc-sol";
  const name = holdingName(h);
  return <button className="row" onClick={() => onOpen(h)} aria-haspopup="dialog">
    <Monogram name={isUsd ? undefined : name} icon={h.icon} tone={isUsd ? "green" : toneFor(h.assetId)}>{isUsd ? "$" : undefined}</Monogram>
    <span className="row-main"><span className="row-title">{name} <IssuerTag issuer={h.issuer} />{h.lockedQty && <span className="lock-tag" title={`${h.lockedQty} ${h.token ?? ""} in a loan`}><Lock size={11} /> {h.lockedQty} locked</span>}</span><span className="row-sub">{h.qty && h.token ? `${h.qty} ${h.token}` : h.subtitle}</span></span>
    <span className="row-end"><span className="row-value">{fmtUsd6(h.valueUsd6)}</span><PriceTag token={h.token} usd6={h.price?.usd6PerUnit} /></span>
    <ChevronRight size={16} className="row-chev" />
  </button>;
}

export function Holdings() {
  const { navigate } = useApp();
  const h = useApi("holdings", api.holdings);
  const b = h.data?.balance;
  const owned = centsOf(b?.byType.stocksCommodities), total = centsOf(b?.totalUsd6);
  const sections = h.data?.sections ?? [];
  const [open, setOpen] = useState<Row | null>(null);
  const close = useCallback(() => setOpen(null), []);
  return <div className="page">
    <header className="page-head">
      <div><p className="kicker">Your portfolio</p><h1 className="h-page">Holdings</h1></div>
      <div className="head-end"><button className="link" onClick={() => navigate("/settings")}>Wallet <ChevronRight size={15} /></button><HeaderActions items={["funds", "jars", "markets", "activity"]} /></div>
    </header>
    <ErrorState error={h.error} onRetry={h.reload} />

    {h.loading ? <Skeleton h={150} /> : <section className="card alloc" aria-label="Balance">
      <div className="alloc-top">
        <div><p className="micro">You own</p><Money cents={owned} className="alloc-num" /><p className="sub">Companies and materials</p></div>
        <div className="alloc-right"><p className="micro">Dollars</p><Money cents={centsOf(b?.byType.stablecoins)} className="alloc-num muted-num" /><p className="sub">Free + in jars</p></div>
      </div>
      <div className="alloc-bar" role="img" aria-label={`${pct(owned, total || 1n)}% owned`}>
        <span className="tone-bg-gold" style={{ flexGrow: Number(owned) || 0 }} />
        <span className="tone-bg-green" style={{ flexGrow: Number(total - owned) || 1 }} />
      </div>
      {b?.stale && <p className="sub">Prices may be out of date.</p>}
      {BigInt(b?.loansOwedUsd6 ?? "0") > 0n && <p className="sub">Owed on loans {fmtUsd6(b?.loansOwedUsd6)} · your total is after it</p>}
      <button className="row jars-link" onClick={() => navigate("/jars")}>
        <span className="row-main"><span className="row-title">In jars {fmtUsd6(b?.usdc.inJarsUsd6)}</span><span className="row-sub">Saved for your next buys</span></span>
        <span className="link">Go to Jars <ChevronRight size={15} /></span>
      </button>
    </section>}

    {h.data && !sections.some(s => s.rows.length) && <Empty title="You don't own anything yet" body="Add a purchase to fill a jar, or buy directly. Shares land in your own wallet and show up here.">
      <div className="btn-row center-row">
        {marketsOn && <button className="button primary" onClick={() => navigate("/markets")}>Browse Markets</button>}
        <button className={`button ${marketsOn ? "secondary" : "primary"}`} onClick={() => navigate("/jars")}>Go to Jars</button>
      </div>
    </Empty>}

    <LoansSection />

    <div className="two-col">
      {/* What you own on the left; money on the right: dollars, then crypto. */}
      {[sections.filter(s => !MONEY.includes(s.key)), sections.filter(s => MONEY.includes(s.key))].map((col, i) => <div key={i}>
        {col.filter(s => s.rows.length).map(s => <section key={s.key} className="block">
          <div className="block-head"><h2 className="h-section">{sectionTitle[s.key] ?? s.key}</h2><span className="sub">{fmtUsd6(s.totalUsd6)}</span></div>
          <div className="card list">{s.rows.map(r => <HoldingRow key={r.assetId} h={r} onOpen={setOpen} />)}</div>
        </section>)}
      </div>)}
    </div>
    <AssetSheet row={open} onClose={close} />
  </div>;
}

export function Holding({ id }: { id: string }) {
  const { navigate, notify } = useApp();
  const d = useApi(`holding:${id}`, () => api.holding(id));
  const [hide, setHide] = useState(true);
  const name = assetName(id, d.data?.name);
  const proof = d.data?.proof;
  const token = d.data?.token ?? "";
  const when = (iso?: string) => iso ? new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : undefined;
  const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;
  type Step = { key: string; label: string; sub?: string; href?: string; go?: string; linkLabel?: string; done: boolean };
  const steps: Step[] = !proof?.batchId ? [] : [
    proof.source === "market"
      ? { key: "src", label: "Ordered in Markets", sub: when(proof.startedAt), done: true }
      : { key: "src", label: proof.receipts ? `Saved from ${proof.receipts.count} receipt${proof.receipts.count > 1 ? "s" : ""}` : `Saved in your ${name} jar`,
          sub: proof.receipts?.lastAt ? `Last receipt ${when(proof.receipts.lastAt)}` : undefined, go: proof.receipts?.lastId ? `/add/${proof.receipts.lastId}` : undefined, linkLabel: "Receipt", done: true },
    proof.arcTx
      ? { key: "arc", label: "USDC moved from Arc to Solana", sub: `Arc ${short(proof.arcTx)} · ${when(proof.startedAt) ?? ""}`, href: proof.links.arc, linkLabel: "Arc explorer", done: true }
      : { key: "arc", label: "Paid from your Solana USDC", sub: "No bridge needed", done: true },
    { key: "swap", label: proof.qty ? `${proof.qty} ${token} bought on Jupiter` : `${name} bought on Jupiter`,
      sub: proof.venueTx ? [proof.fillPriceUsd6 && `at ${fmtUsd6(proof.fillPriceUsd6)}`, proof.spentUsd6 && `${fmtUsd6(proof.spentUsd6)} spent`, when(proof.finishedAt)].filter(Boolean).join(" · ") : "Waiting for the swap",
      href: proof.links.venue, linkLabel: "Solscan", done: !!proof.venueTx },
    { key: "arkiv", label: proof.arkiv ? `${token || name} verified on Arkiv` : "Token record on Arkiv", sub: proof.arkiv ? `Entity ${short(proof.arkiv.key)}` : "Not found right now",
      href: proof.arkiv?.url, linkLabel: "Arkiv", done: !!proof.arkiv },
  ];
  const shareText = `I bought something I love. Now I own a piece of ${name}.`;
  const free = d.data?.freeQty ?? d.data?.qty;
  return <div className="page flow wide">
    <FlowHead title={name} kicker={d.data?.token} back="/holdings" />
    <ErrorState error={d.error} onRetry={d.reload} />
    <div className="two-col">
      <div>
        {d.loading ? <Skeleton h={100} /> : <section className="card holding-hero">
          <Monogram name={name} icon={d.data?.icon} tone={toneFor(id)} size={60} />
          <div><p className="micro">{name}{d.data?.token ? ` · ${d.data.token}` : ""}</p><Money cents={centsOf(d.data?.valueUsd6)} className="holding-num" /><p className="sub">{!d.data?.qty ? "Nothing bought yet" : d.data.lockedQty ? `${free} ${d.data.token ?? ""} in your wallet · ${d.data.lockedQty} in a loan` : `${d.data.qty} ${d.data.token ?? ""} in your wallet`}</p>
            <div className="hero-tags"><PriceTag token={d.data?.token} usd6={d.data?.price?.usd6PerUnit} />{d.data && BigInt(d.data.avgPriceUsd6 || "0") > 0n && <span className="sub">You paid {fmtUsd6(d.data.avgPriceUsd6)} avg</span>}</div></div>
        </section>}
        {d.data?.token && <section className="card holding-acts"><AssetActions h={d.data} /></section>}
        {d.data?.token && d.data.qty && <BorrowCard assetId={id} token={d.data.token} />}

        {d.data && BigInt(d.data.spentThisYearUsd6 || "0") > 0n && <section className="card versus" aria-label="Spent versus owned">
          <p className="versus-copy">You spent <b>{fmtUsd6(d.data.spentThisYearUsd6)}</b> on {name} this year. You now own <b className="pos">{fmtUsd6(d.data.valueUsd6)}</b> of {name}.</p>
          <div className="versus-bars">
            <div><span className="sub">Spent</span><span className="vbar"><i style={{ width: "100%" }} /></span><b>{fmtUsd6(d.data.spentThisYearUsd6)}</b></div>
            <div><span className="sub">Own</span><span className="vbar own"><i style={{ width: `${Math.max(2, pct(BigInt(d.data.valueUsd6), BigInt(d.data.spentThisYearUsd6)))}%` }} /></span><b>{fmtUsd6(d.data.valueUsd6)}</b></div>
          </div>
        </section>}

        <section className="block" aria-labelledby="proof">
          <div className="block-head"><h2 id="proof" className="h-section">Proof trail for the last buy</h2>
            {marketsOn && d.data?.token && <button className="link" onClick={() => navigate(`/markets/${encodeURIComponent(id)}?trades=1`)}>All trades <ChevronRight size={15} /></button>}</div>
          {d.loading ? <SkeletonList rows={4} /> : !steps.length ? <p className="sub">No buys yet. Your first buy shows its proof here.</p> : <ol className="timeline card">
            {steps.map(s => <li key={s.key} className={s.done ? "" : "pending"}>
              <span className="tl-dot">{s.done ? <Check size={13} strokeWidth={2.6} /> : null}</span>
              <span className="row-main"><span className="row-title">{s.label}</span>{s.sub && <span className="row-sub mono">{s.sub}</span>}</span>
              {s.href ? <a className="fineprint" href={s.href} target="_blank" rel="noreferrer"><ExternalLink size={14} /> {s.linkLabel ?? "View"}</a>
                : s.go ? <button className="fineprint link-btn" onClick={() => navigate(s.go!)}>{s.linkLabel} <ChevronRight size={14} /></button> : null}
            </li>)}
          </ol>}
        </section>
      </div>

      <div>
        <section className="block" aria-labelledby="share" id="share">
          <div className="block-head"><h2 id="share" className="h-section">Share it</h2>
            <button className="link" onClick={() => setHide(!hide)} aria-pressed={hide}>{hide ? <EyeOff size={15} /> : <Eye size={15} />} {hide ? "Amounts hidden" : "Amounts shown"}</button>
          </div>
          <div className="share-card">
            <Tilt className="share-art" strength={6}><Creative name="coin" /></Tilt>
            <p className="micro gold">Own what you buy.</p>
            <h3 className="share-line">Now I own a piece of {name}.</h3>
            {!hide && d.data && <p className="share-amt">{fmtUsd6(d.data.valueUsd6)} of {name}</p>}
            <span className="share-logo"><Logo /></span>
          </div>
          <div className="btn-row">
            <button className="button secondary" onClick={() => { navigator.clipboard?.writeText(shareText).then(() => notify("Share text copied"), () => {}); }}><Copy size={16} /> Copy text</button>
            <button className="button quiet" onClick={() => { if (navigator.share) navigator.share({ text: shareText }).catch(() => {}); else notify("Share text copied"); }}><Share2 size={16} /> More</button>
          </div>
        </section>
        {d.data?.issuerNote && <p className="fineprint">{d.data.issuerNote}</p>}
      </div>
    </div>
  </div>;
}

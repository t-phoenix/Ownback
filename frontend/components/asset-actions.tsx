"use client";

import { useState } from "react";
import { ChevronRight, ExternalLink } from "lucide-react";
import { useApp } from "./app-context";
import { ColorIcon, type IconName } from "./color-icon";
import { Money, Monogram, PriceTag, Sheet, Spinner, StepIcon } from "./ui";
import { ReceiveCard } from "./funds";
import { api, ApiError, type HoldingRow as Row, type MoveProgress } from "../lib/api";
import { signAction } from "../lib/sign-action";
import { errorCopy } from "../lib/copy";
import { useSession } from "./session-context";
import { useApi, refreshAll } from "../lib/use-api";
import { assetName, toneFor } from "../lib/assets";
import { centsOf, fmtUsd6 } from "../lib/money";
import { marketsOn } from "../lib/flags";
import { dollarsToUsd6, usd6ToDollarsInput } from "./screens/buy";

const isUsd = (id: string) => id === "usdc" || id === "usdc-sol";
export const holdingName = (h: Row) => isUsd(h.assetId) || h.assetId === "sol" ? h.name : assetName(h.assetId, h.name);

/** Everything you can do with one asset you hold. Send, Buy and Sell open their screens; Receive and Bridge open right here. */
export function AssetActions({ h }: { h: Row }) {
  const { navigate } = useApp();
  const { me } = useSession();
  const [view, setView] = useState<"receive" | "bridge" | null>(null);
  const id = h.assetId, usd = isUsd(id), stock = !usd && id !== "sol";
  const enc = encodeURIComponent(id);
  const lend = useApi(me?.loans && stock ? "loanstocks" : null, api.loanStocks);
  const lendable = !!lend.data?.assets.some(s => s.assetId === id);
  const free = h.freeQty ?? h.qty; // shares locked in a loan can't move
  const has = usd ? BigInt(h.valueUsd6 || "0") > 0n : !!free && !/^0*\.?0*$/.test(free);
  const sendKey = id === "usdc" ? "arc" : id === "usdc-sol" ? "sol" : id === "sol" ? "sol-native" : enc;
  const acts: { icon: IconName; label: string; go: () => void; off?: boolean; on?: boolean }[] = [
    ...(stock ? [
      { icon: "buy" as const, label: "Buy", go: () => navigate(marketsOn ? `/markets/${enc}?trade=buy` : `/buy/review?asset=${enc}`) },
      { icon: "sell" as const, label: "Sell", go: () => navigate(marketsOn ? `/markets/${enc}?trade=sell` : `/sell/review/${enc}`), off: !has || BigInt(h.valueUsd6 || "0") <= 0n },
    ] : []),
    ...(stock && me?.loans && (lendable || lend.loading) ? [{ icon: "borrow" as const, label: "Borrow", go: () => navigate(`/borrow?asset=${enc}`), off: !lendable || !has }] : []),
    { icon: "send", label: "Send", go: () => navigate(`/send?asset=${sendKey}`), off: !has },
    { icon: "receive", label: "Receive", go: () => setView(v => v === "receive" ? null : "receive"), on: view === "receive" },
    { icon: "bridge", label: "Bridge", go: () => setView(v => v === "bridge" ? null : "bridge"), off: id !== "usdc-sol" || !has, on: view === "bridge" },
  ];
  const why = id === "usdc" ? "No need to bridge this: your USDC on Arc moves to Solana by itself when you buy."
    : id === "sol" ? "SOL stays on Solana. It pays network fees if you choose to pay gas yourself."
    : stock ? `${h.token ?? "This token"} exists on Solana only, so it can't be bridged.` : null;
  return <>
    <div className={`act-grid ${acts.length > 5 ? "six" : ""}`} style={acts.length > 5 ? undefined : { gridTemplateColumns: `repeat(${acts.length}, minmax(0, 1fr))` }}>
      {acts.map(a => <button key={a.label} className={`act-tile ${a.on ? "on" : ""}`} disabled={a.off} aria-expanded={a.label === "Receive" || a.label === "Bridge" ? !!a.on : undefined} onClick={a.go}><ColorIcon name={a.icon} size={38} /><span>{a.label}</span></button>)}
    </div>
    {why && !view && <p className="fineprint center">{why}</p>}
    {view === "receive" && <div className="act-panel"><ReceiveCard chain={id === "usdc" ? "arc" : "solana"} token={usd ? "USDC" : h.token ?? h.name} /></div>}
    {view === "bridge" && <div className="act-panel"><MoveToArc max={h.valueUsd6} /></div>}
  </>;
}

/** Tapping any row in Holdings: what it is, what it's worth, and every action. */
export function AssetSheet({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const { navigate } = useApp();
  const name = row ? holdingName(row) : "";
  const usd = !!row && isUsd(row.assetId);
  return <Sheet open={!!row} onClose={onClose} title={name}>
    {row && <>
      <div className="asset-top">
        <Monogram name={usd ? undefined : name} icon={row.icon} tone={usd ? "green" : toneFor(row.assetId)} size={56}>{usd ? "$" : undefined}</Monogram>
        <div className="row-main"><Money cents={centsOf(row.valueUsd6)} className="asset-num" /><span className="row-sub wrap">{row.qty && row.token ? `${row.qty} ${row.token}` : row.subtitle}{row.lockedQty ? ` · ${row.lockedQty} in a loan` : ""}</span></div>
        <PriceTag token={row.token} usd6={row.price?.usd6PerUnit} />
      </div>
      <AssetActions key={row.assetId} h={row} />
      {row.lockedQty && <button className="row asset-more" onClick={() => navigate("/loans")}><span className="row-main"><span className="row-title">{row.lockedQty} {row.token} in a loan</span><span className="row-sub">See what you owe, repay, or take it back</span></span><ChevronRight size={16} className="row-chev" /></button>}
      {!usd && row.assetId !== "sol" && <button className="row asset-more" onClick={() => navigate(`/holdings/${encodeURIComponent(row.assetId)}`)}><span className="row-main"><span className="row-title">Details and proof</span><span className="row-sub">What you paid, your last buy, and its on-chain trail</span></span><ChevronRight size={16} className="row-chev" /></button>}
    </>}
  </Sheet>;
}

/** Solana USDC → CCTP → your Arc wallet. You sign on Solana; Ownback pays SOL and the Arc mint gas. */
function MoveToArc({ max }: { max: string }) {
  const [amt, setAmt] = useState("");
  const [phase, setPhase] = useState<"idle" | "building" | "signing" | "sending">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [moveId, setMoveId] = useState<string | null>(null);
  const m = useApi<MoveProgress | null>(moveId ? `move:${moveId}` : null, () => api.moveProgress(moveId!), { pollMs: 3000 });
  const go = async () => {
    const usd6 = dollarsToUsd6(amt || usd6ToDollarsInput(max));
    if (!usd6 || BigInt(usd6) > BigInt(max)) { setErr("Enter an amount up to your Solana USDC"); return; }
    setErr(null); setPhase("building");
    try {
      const { moveId: id, action } = await api.moveToArc(usd6);
      setPhase("signing");
      const signed = await signAction(action);
      setPhase("sending");
      await api.moveSubmit(id, signed.signedTx!);
      setMoveId(id); refreshAll();
    } catch (e) { setErr(errorCopy(e instanceof ApiError ? e.code : (e as { code?: string }).code)); }
    finally { setPhase("idle"); }
  };
  const st = m.data;
  const label = phase === "building" ? "Preparing…" : phase === "signing" ? "Approve in wallet…" : phase === "sending" ? "Burning on Solana…" : null;
  return !moveId ? <>
    <p className="sub">Move USDC from Solana to your Arc wallet through Circle CCTP, usually in a minute.</p>
    <label className="field" htmlFor="move-amt">Amount (USD)
      <div className="btn-row"><input id="move-amt" inputMode="decimal" value={amt} placeholder={usd6ToDollarsInput(max)} onChange={e => setAmt(e.target.value)} disabled={!!label} />
        <button type="button" className="chip" onClick={() => setAmt(usd6ToDollarsInput(max))}>Max</button></div>
    </label>
    <p className="fineprint">{fmtUsd6(max)} available on Solana.</p>
    {err && <p className="error" role="alert">{err}</p>}
    <button className="button primary full" disabled={!!label} onClick={go}>{label ? <><Spinner /> {label}</> : "Move to Arc"}</button>
  </> : <ol className="card list track" aria-live="polite">
    <li className="row done"><StepIcon state="done" /><span className="row-main"><span className="row-title">Burned on Solana</span></span>{st?.links.sol && <a className="fineprint" href={st.links.sol} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Solscan</a>}</li>
    <li className={`row ${st?.status === "sent" ? "done" : "active"}`}><StepIcon state={st?.status === "sent" ? "done" : "active"} /><span className="row-main"><span className="row-title">{st?.status === "sent" ? "Arrived on Arc" : "Circle attests, then we mint on Arc"}</span>{st?.error && <span className="row-sub">Retrying: {st.error}</span>}</span>{st?.links.arc && <a className="fineprint" href={st.links.arc} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Arc</a>}</li>
  </ol>;
}

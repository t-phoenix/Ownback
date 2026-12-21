"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ExternalLink, Trash2 } from "lucide-react";
import { useApp } from "../app-context";
import { useSession } from "../session-context";
import { Coin3D, ConfirmAction, Monogram, Spinner, StepIcon } from "../ui";
import { ErrorState, Skeleton } from "../states";
import { api } from "../../lib/api";
import { useApi, refreshAll } from "../../lib/use-api";
import { fmtUsd6 } from "../../lib/money";
import { decimalToRaw, rawToDecimal } from "../../lib/amounts";
import { EVM_ADDR, SOL_ADDR, runSend, sendErrorCopy, sendPicks, type SendPick } from "../../lib/wallet-send";
import { toneFor } from "../../lib/assets";
import { FlowHead } from "./home";

/** Send USDC or a share token from the user's own wallet to any address on the same network. */
export function Send({ asset }: { asset?: string } = {}) {
  const { navigate, back: goBack, notify } = useApp();
  const w = useApi("wallet:assets", api.walletAssets);
  const picks = useMemo(() => sendPicks(w.data), [w.data]);
  const [key, setKey] = useState<string | null>(asset ?? null);
  const [showAll, setShowAll] = useState(false);
  const pick = picks.find(p => p.key === key) ?? picks[0];
  // From an asset page: show just that asset, with Change to pick another.
  const shown = asset && !showAll && picks.some(p => p.key === asset) ? picks.filter(p => p.key === pick?.key) : picks;
  const back = asset?.includes(":") ? `/holdings/${encodeURIComponent(asset)}` : asset ? "/holdings" : "/";
  const [to, setTo] = useState("");
  const [amt, setAmt] = useState("");
  const [phase, setPhase] = useState<"idle" | "building" | "signing" | "sending">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ url: string; what: string } | null>(null);

  const go = async () => {
    if (!pick) return;
    const dest = to.trim();
    const raw = decimalToRaw(amt, pick.decimals);
    if (!(pick.chain === "arc" ? EVM_ADDR : SOL_ADDR).test(dest)) { setErr(pick.chain === "arc" ? "Paste an Arc (EVM) address that starts with 0x." : "Paste a Solana address."); return; }
    if (!raw || raw > pick.maxRaw) { setErr(`Enter an amount up to ${rawToDecimal(pick.maxRaw, pick.decimals)} ${pick.unit}.`); return; }
    setErr(null); setPhase("building");
    try {
      const r = await api.walletSend({ chain: pick.chain, asset: pick.asset, to: dest, amountRaw: raw.toString() });
      setPhase("signing");
      const url = await runSend(r, dest, raw, () => setPhase("sending")); // checked against what the user typed, not the echo
      refreshAll(); notify("Sent");
      setDone({ url, what: `${rawToDecimal(raw, pick.decimals)} ${pick.unit}` });
    } catch (e) { setErr(sendErrorCopy(e)); }
    finally { setPhase("idle"); }
  };

  const busy = phase !== "idle";
  const label = phase === "building" ? "Preparing…" : phase === "signing" ? "Approve in your wallet…" : "Sending…";
  return <div className="page flow narrow">
    <FlowHead title="Send" back={back} />
    {done ? <>
      <div className="center celebrate">
        <Coin3D size={120} />
        <p className="kicker">On its way</p>
        <h1 className="h-hero">Sent {done.what}</h1>
        <p className="sub">To {to.trim().slice(0, 6)}…{to.trim().slice(-4)}</p>
        <a className="button secondary" href={done.url} target="_blank" rel="noreferrer"><ExternalLink size={16} /> View on explorer</a>
      </div>
      <div className="dock"><button className="button primary full lg" onClick={() => goBack(back)}>Done</button></div>
    </> : <>
      <p className="lede left">Send from your own wallet to any address on the same network. Sends can&apos;t be undone.</p>
      <ErrorState error={w.error} onRetry={w.reload} />
      {w.loading && <Skeleton h={180} mt={16} />}
      {w.data && !picks.length && <section className="card"><p className="sub">Nothing to send yet.</p><button className="button primary full" onClick={() => navigate("/funds")}>Add funds</button></section>}
      {pick && <>
        <TokenPicker picks={shown} pick={pick} disabled={busy} onPick={p => { setKey(p.key); setAmt(""); setErr(null); }}
          more={shown.length < picks.length ? () => setShowAll(true) : undefined} />
        <label className="field" htmlFor="send-to" style={{ marginTop: 16 }}>To {pick.chain === "arc" ? "(Arc / EVM address)" : "(Solana address)"}
          <input id="send-to" value={to} onChange={e => setTo(e.target.value)} placeholder={pick.chain === "arc" ? "0x…" : "Solana address"} autoComplete="off" autoCapitalize="off" spellCheck={false} disabled={busy} />
        </label>
        <label className="field" htmlFor="send-amt" style={{ marginTop: 12 }}>Amount ({pick.unit})
          <div className="btn-row" style={{ marginTop: 0 }}>
            <input id="send-amt" inputMode="decimal" value={amt} placeholder={rawToDecimal(pick.maxRaw, pick.decimals)} onChange={e => setAmt(e.target.value)} disabled={busy} />
            <button type="button" className="chip" onClick={() => setAmt(rawToDecimal(pick.maxRaw, pick.decimals))} disabled={busy}>Max</button>
          </div>
        </label>
        <p className="fineprint">{pick.chain === "arc"
          ? `Arc network fee comes from your USDC (about ${fmtUsd6(w.data?.arc.reserveUsd6)} is kept back for it). Only send to an address that can receive USDC on Arc.`
          : "Ownback pays the Solana network fee. Only send to a Solana address."}</p>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="button primary full" disabled={busy || !to.trim()} onClick={go}>{busy ? <><Spinner /> {label}</> : `Send ${pick.unit}`}</button>
      </>}
    </>}
  </div>;
}

const CHAIN_NAME = { arc: "Arc", solana: "Solana" } as const;

/** USDC's mark (a $ in its blue coin): no remote logo needed for the stablecoin. */
function UsdcIcon({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="usdc-icon"><circle cx="16" cy="16" r="16" fill="#2775CA" /><text x="16" y="21.5" textAnchor="middle" fontSize="16" fontWeight="700" fill="#fff" fontFamily="system-ui, sans-serif">$</text></svg>;
}

/** Token logo with a network badge in the corner, so the chain is visible at a glance as well as in words. */
function TokenIcon({ p, size = 36 }: { p: SendPick; size?: number }) {
  return <span className="token-icon" style={{ width: size, height: size }}>
    {p.asset === "usdc" ? <UsdcIcon size={size} /> : <Monogram name={p.unit} icon={p.icon} tone={toneFor(p.asset)} size={size} />}
    <span className={`chain-badge chain-${p.chain}`} aria-hidden="true">{p.chain === "arc" ? "A" : "S"}</span>
  </span>;
}

/** The Send screen's "what to send": one dropdown, grouped by network. Same picks and keys as before. */
function TokenPicker({ picks, pick, onPick, disabled, more }: { picks: SendPick[]; pick: SendPick; onPick: (p: SendPick) => void; disabled: boolean; more?: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const bal = (p: SendPick) => `${rawToDecimal(p.maxRaw, p.decimals)} ${p.unit}`;
  const groups = (["arc", "solana"] as const).map(c => ({ c, items: picks.filter(p => p.chain === c) })).filter(g => g.items.length);
  return <div className="token-picker" ref={box}>
    <p className="field-label">What to send</p>
    <button type="button" className="token-select" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(o => !o)} disabled={disabled}>
      <TokenIcon p={pick} />
      <span className="row-main"><span className="row-title">{pick.label}</span><span className="row-sub"><span className={`chain-pill chain-${pick.chain}`}>{CHAIN_NAME[pick.chain]} network</span> {bal(pick)}</span></span>
      <ChevronDown size={18} className={`token-chev ${open ? "up" : ""}`} aria-hidden="true" />
    </button>
    {open && <div className="token-menu card" role="listbox" aria-label="What to send">
      {groups.map(g => <div key={g.c} role="group" aria-label={`${CHAIN_NAME[g.c]} network`}>
        <p className="micro token-group">{CHAIN_NAME[g.c]} network</p>
        {g.items.map(p => <button key={p.key} type="button" role="option" aria-selected={p.key === pick.key} className={`row token-opt ${p.key === pick.key ? "on" : ""}`} onClick={() => { onPick(p); setOpen(false); }}>
          <TokenIcon p={p} size={32} />
          <span className="row-main"><span className="row-title">{p.label}</span><span className="row-sub">{p.unit} · {CHAIN_NAME[p.chain]}</span></span>
          <span className="row-value soft">{rawToDecimal(p.maxRaw, p.decimals)}</span>
          {p.key === pick.key ? <Check size={18} className="pos" aria-hidden="true" /> : <span style={{ width: 18 }} aria-hidden="true" />}
        </button>)}
      </div>)}
      {more && <button type="button" className="row token-opt" onClick={() => { more(); }}><span className="row-main"><span className="row-sub">Show everything in your wallet</span></span></button>}
    </div>}
  </div>;
}

type Step = { label: string; state: "idle" | "active" | "done"; url?: string };

/** Delete wallet: send everything that's left to addresses the user gives, then delete the Ownback account. */
export function DeleteWallet() {
  const { navigate, notify } = useApp();
  const { signOut } = useSession();
  const w = useApi("wallet:assets", api.walletAssets);
  const d = w.data;
  const arcLeft = d ? BigInt(d.arc.usdcUsd6) + BigInt(d.arc.vaultFreeUsd6) : 0n;
  const solLeft = d ? BigInt(d.solana.usdcUsd6) > 0n || d.solana.tokens.length > 0 : false;
  const [arcTo, setArcTo] = useState("");
  const [solTo, setSolTo] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const empty = !!d && arcLeft <= BigInt(d.arc.reserveUsd6) && !solLeft;

  const sweep = async () => {
    const a = arcLeft > BigInt(d?.arc.reserveUsd6 ?? "0") ? arcTo.trim() : "", s = solLeft ? solTo.trim() : "";
    if (a && !EVM_ADDR.test(a)) { setErr("Paste an Arc (EVM) address that starts with 0x."); return; }
    if (s && !SOL_ADDR.test(s)) { setErr("Paste a Solana address."); return; }
    if (!a && !s) { setErr("Paste where your money should go."); return; }
    setErr(null); setBusy(true);
    const log: Step[] = [];
    const show = (st: Step) => { log.push(st); setSteps([...log]); return log.length - 1; };
    const mark = (i: number, url?: string) => { log[i] = { ...log[i], state: "done", url }; setSteps([...log]); };
    try {
      if (a) {
        const r = await api.walletClose({ arcTo: a });
        if (r.arc) { const i = show({ label: `Send ${fmtUsd6(r.arc.amountUsd6)} USDC on Arc`, state: "active" }); mark(i, await runSend(r.arc, a)); }
      }
      for (let n = 0; s && n < 10; n++) {
        const r = await api.walletClose({ solTo: s });
        if (!r.solana) break;
        const i = show({ label: n ? "Send the rest on Solana" : "Send everything on Solana", state: "active" });
        mark(i, await runSend(r.solana, s));
        if (!r.solana.more) break;
      }
      refreshAll(); w.reload(); notify("Wallet emptied");
    } catch (e) { setErr(sendErrorCopy(e)); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true); setErr(null);
    try { await api.deleteAccount(); await signOut(); navigate("/signin"); }
    catch (e) { setErr(sendErrorCopy(e)); setBusy(false); }
  };

  return <div className="page flow narrow">
    <FlowHead title="Delete wallet" back="/settings" />
    <p className="lede left">Send everything left in your wallet to addresses you choose, then delete your Ownback account and data.</p>
    <ErrorState error={w.error} onRetry={w.reload} />
    {w.loading && <Skeleton h={160} mt={16} />}
    {d && <section className="card list">
      <div className="row"><span className="row-main row-title">USDC on Arc</span><span className="row-value">{fmtUsd6(arcLeft.toString())}</span></div>
      <div className="row"><span className="row-main row-title">USDC on Solana</span><span className="row-value">{fmtUsd6(d.solana.usdcUsd6)}</span></div>
      {d.solana.tokens.map(t => <div key={t.assetId} className="row"><span className="row-main row-title">{t.name}</span><span className="row-value">{t.qty} {t.token}</span></div>)}
    </section>}
    {d && !empty && <>
      <h2 className="h-section" style={{ marginTop: 20 }}>1 · Send what&apos;s left</h2>
      {arcLeft > BigInt(d.arc.reserveUsd6) && <label className="field" htmlFor="arc-to">Arc / EVM address for your Arc USDC
        <input id="arc-to" value={arcTo} onChange={e => setArcTo(e.target.value)} placeholder="0x…" autoComplete="off" autoCapitalize="off" spellCheck={false} disabled={busy} />
      </label>}
      {solLeft && <label className="field" htmlFor="sol-to" style={{ marginTop: 12 }}>Solana address for your Solana USDC and shares
        <input id="sol-to" value={solTo} onChange={e => setSolTo(e.target.value)} placeholder="Solana address" autoComplete="off" autoCapitalize="off" spellCheck={false} disabled={busy} />
      </label>}
      <p className="fineprint">About {fmtUsd6(d.arc.reserveUsd6)} stays on Arc to pay that network fee. Ownback pays Solana fees. Sends can&apos;t be undone.</p>
      <button className="button primary full" disabled={busy} onClick={sweep}>{busy ? <><Spinner /> Approve in your wallet…</> : "Send everything"}</button>
    </>}
    {steps.length > 0 && <ol className="card list track" aria-live="polite" style={{ marginTop: 12 }}>
      {steps.map((s, i) => <li key={i} className={`row ${s.state}`}><StepIcon state={s.state === "done" ? "done" : "active"} /><span className="row-main"><span className="row-title">{s.label}</span></span>
        {s.url && <a className="fineprint" href={s.url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Explorer</a>}</li>)}
    </ol>}
    {err && <p className="error" role="alert">{err}</p>}
    {d && <>
      <h2 className="h-section" style={{ marginTop: 24 }}>{empty ? "" : "2 · "}Delete your account</h2>
      <p className="sub">Deletes your account, purchases, jars, rules and activity on Ownback. Blockchain records can&apos;t be deleted.
        {empty ? "" : " Anything still in your wallet stays there: sign in again with the same Google account (or seed) to reach it."}</p>
      <div style={{ marginTop: 12 }}><ConfirmAction label={busy ? "Working…" : "Hold to delete my account"} onConfirm={() => { if (!busy) void remove(); }} /></div>
    </>}
    <p className="fineprint center"><Trash2 size={12} /> We can&apos;t undo a deleted account.</p>
  </div>;
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import QRCode from "qrcode";
import { useApp } from "./app-context";
import { useSession } from "./session-context";
import { Sheet, haptic } from "./ui";
import { ErrorState, Skeleton } from "./states";
import { api } from "../lib/api";
import { useApi, refreshAll } from "../lib/use-api";
import { fmtUsd6 } from "../lib/money";

export type FundsChain = "arc" | "solana";
export const CHAIN_LABEL: Record<FundsChain, string> = { arc: "Arc", solana: "Solana" };

export function Qr({ value }: { value: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(value, { type: "svg", margin: 0, color: { dark: "#0E2A1F", light: "#FFFFFF" } }).then(setSvg, () => setSvg("")); }, [value]);
  // The SVG comes from the qrcode library from our own address string, never from user HTML.
  return <div className="qr" role="img" aria-label="QR code for your address" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Your address on one network: QR, the address itself, copy. Used by Add funds and by Receive on any asset. */
export function ReceiveCard({ chain, token }: { chain: FundsChain; token: string }) {
  const { notify } = useApp();
  const { me } = useSession();
  // A brand-new Google user's wallets appear a few seconds after sign-in; fetch once the session has the address.
  const has = chain === "solana" ? me?.solAddress : me?.evmAddress;
  const addr = useApi(has ? `deposit:${chain}` : null, () => api.depositAddress(chain));
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(t); }, [copied]);
  const copy = async () => {
    if (!addr.data) return;
    try { await navigator.clipboard.writeText(addr.data.address); haptic(8); setCopied(true); } catch { notify("Couldn't copy"); }
  };
  if (!has) return <><Skeleton h={260} /><p className="sub center">Setting up your wallet. The first time takes a few seconds.</p></>;
  return <>
    <ErrorState error={addr.error} onRetry={addr.reload} />
    {addr.loading && <Skeleton h={300} />}
    {addr.data && <div className="receive">
      <Qr value={addr.data.address} />
      <button className="receive-addr" onClick={copy} aria-label={`Copy your ${CHAIN_LABEL[chain]} address`}>
        <span className="row-main"><span className="micro">Your {CHAIN_LABEL[chain]} address</span><span className="mono break">{addr.data.address}</span></span>
        <span className={`receive-copy ${copied ? "ok" : ""}`}>{copied ? <><Check size={15} strokeWidth={2.6} /> Copied</> : <><Copy size={15} /> Copy</>}</span>
      </button>
      <p className="receive-warn">Send only <b>{token}</b> on the <b>{CHAIN_LABEL[chain]}</b> network. Anything else sent here may be lost.</p>
    </div>}
  </>;
}

/** Tells the user the moment their USDC lands. Arc deposits are recorded by the server; Solana ones show as a higher balance. */
function Arrival({ chain }: { chain: FundsChain }) {
  const { notify } = useApp();
  const arc = chain === "arc";
  // Only deposits that land while this is open (2 min grace for a send made just before opening it).
  const [since] = useState(() => new Date(Date.now() - 120_000).toISOString());
  const watch = useApi(arc ? `watch:arc:${since}` : null, () => api.depositWatch("arc", since), { pollMs: 5000 });
  const wallet = useApi(arc ? null : `watch:solana:${since}`, api.walletAssets, { pollMs: 10_000 });
  const start = useRef<bigint | null>(null);
  const said = useRef<string | null>(null);
  const [got, setGot] = useState<string | null>(null);
  const tell = (key: string, usd6: string) => { if (said.current === key) return; said.current = key; setGot(usd6); haptic([10, 40, 10]); notify(`${fmtUsd6(usd6)} added`); refreshAll(); };
  useEffect(() => { const d = watch.data?.deposit; if (d?.status === "added") tell(d.id, d.amountUsd6); });
  useEffect(() => {
    if (!wallet.data || wallet.data.stale) return;
    const now = BigInt(wallet.data.solana.usdcUsd6);
    if (start.current != null && now > start.current) tell(now.toString(), (now - start.current).toString());
    start.current = now;
  });
  return <p className={`receive-wait ${got ? "ok" : ""}`} role="status">{got ? <><Check size={16} strokeWidth={2.6} /> {fmtUsd6(got)} arrived</> : <><span className="pulse" /> Watching for your USDC. You can close this; it lands either way.</>}</p>;
}

/** Add funds: a sheet over any screen. Only the two networks Ownback reads; USDC on another chain would never show up. */
export function FundsSheet({ chain, onClose }: { chain: FundsChain | null; onClose: () => void }) {
  const [pick, setPick] = useState<FundsChain>("arc");
  useEffect(() => { if (chain) setPick(chain); }, [chain]);
  return <Sheet open={!!chain} onClose={onClose} title="Add funds">
    <p className="sub funds-lede">Send USDC from an exchange or another wallet. It shows up in <b>Your dollars</b>.</p>
    <div className="net-pick" role="radiogroup" aria-label="Network">
      {([["arc", "Fills jars and pays for buys"], ["solana", "Ready to buy with right away"]] as const).map(([k, why]) =>
        <button key={k} role="radio" aria-checked={pick === k} className={pick === k ? "on" : ""} onClick={() => { setPick(k); haptic(4); }}>
          <span className={`net-dot chain-${k}`} aria-hidden="true">{CHAIN_LABEL[k][0]}</span>
          <span className="row-main"><strong>{CHAIN_LABEL[k]}</strong><span className="row-sub wrap">{why}</span></span>
          {pick === k && <Check size={17} strokeWidth={2.6} />}
        </button>)}
    </div>
    <ReceiveCard key={pick} chain={pick} token="USDC" />
    <Arrival key={`w-${pick}`} chain={pick} />
    <p className="fineprint center">$1 or more. Usually under a minute after it leaves the other wallet.</p>
  </Sheet>;
}

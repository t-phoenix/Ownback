"use client";

/** Many purchases, one OK: tick the ones you want, see what every jar gets in total, and approve once. */
import { useMemo, useState } from "react";
import { ChevronRight, CircleAlert, CircleCheck, ShieldCheck } from "lucide-react";
import { useApp } from "../app-context";
import { ColorIcon } from "../color-icon";
import { ConfirmAction, Money, Monogram, Spinner } from "../ui";
import { Empty, ErrorState, SkeletonList } from "../states";
import { api, type PendingPurchase } from "../../lib/api";
import { refreshAll, useApi } from "../../lib/use-api";
import { signAction } from "../../lib/sign-action";
import { assetName, toneFor } from "../../lib/assets";
import { centsOf, fmtUsd, fmtUsd6 } from "../../lib/money";
import { jarTotals, picked } from "../../lib/pending-jars";
import { FlowHead } from "./home";
import { fullWhen } from "./gmail";
import { ShopIcon } from "./invoice-icons";
import { Tick } from "./invoice-list";

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** Same steps as confirming one purchase. The server's word decides whether it was saved. */
async function save(p: PendingPurchase) {
  try {
    const { action } = await api.confirm(p.id, picked(p).map(a => ({ assetId: a.assetId, amountUsd6: a.amountUsd6 })));
    await api.confirmSubmitted(p.id, (await signAction(action)).txHash);
    return true;
  } catch { return (await api.purchase(p.id).catch(() => null))?.status === "saved"; }
}

export function ReviewPurchases() {
  const { navigate } = useApp();
  const data = useApi("gmail:pending", api.pending); // "gmail" keys never stay on the device
  const [ticks, setTicks] = useState<Record<string, boolean>>({}); // unsure matches start off
  const [at, setAt] = useState<number | null>(null);
  const [end, setEnd] = useState<{ saved: number; usd6: bigint; jars: number; failed: number } | null>(null);
  const items = useMemo(() => data.data?.items ?? [], [data.data]);
  const on = (p: PendingPurchase) => ticks[p.id] ?? p.status !== "needs_review";
  const chosen = items.filter(p => on(p) && picked(p).length), jars = jarTotals(chosen), total = jars.reduce((n, j) => n + j.usd6, 0n);
  const all = items.length > 0 && chosen.length === items.filter(p => picked(p).length).length;

  const go = async () => {
    if (at !== null) return;
    const ok: PendingPurchase[] = [];
    for (let i = 0; i < chosen.length; i++) { setAt(i); if (await save(chosen[i])) ok.push(chosen[i]); }
    const got = jarTotals(ok);
    setEnd({ saved: ok.length, usd6: got.reduce((n, j) => n + j.usd6, 0n), jars: got.length, failed: chosen.length - ok.length });
    setAt(null); setTicks({}); refreshAll();
  };

  return <div className="page flow wide">
    <FlowHead title="Review and fill jars" back="/receipts" />
    {end && <div className={`callout ${end.failed ? "warn" : ""} rv-end`} role="status">{end.failed ? <CircleAlert size={18} /> : <CircleCheck size={18} />}<div>
      <strong>{end.saved ? `${fmtUsd6(end.usd6)} set aside in ${many(end.jars, "jar")}` : "Nothing was saved"}</strong>
      <p>{end.saved ? `From ${many(end.saved, "purchase")}. ` : ""}{end.failed ? `${many(end.failed, "purchase")} couldn’t be saved. They’re still below, so you can try again.` : "You’ll approve each buy yourself."}</p>
      <button className="button secondary sm" onClick={() => navigate("/jars")}>See your jars</button></div></div>}
    <ErrorState error={data.error} onRetry={data.reload} />
    {data.loading && <SkeletonList rows={4} />}
    {data.data && !items.length && !end && <Empty title="Nothing is waiting" body="New purchases show up here once we’ve found the companies behind them."><button className="button primary" onClick={() => navigate("/add")}>Add a purchase</button></Empty>}
    {!!items.length && <div className="two-col confirm-cols rv">
      <div>
        <div className="iv-all"><Tick on={all} some={chosen.length > 0} disabled={at !== null} label="Select all" onChange={x => setTicks(Object.fromEntries(items.map(p => [p.id, x])))} /><span>{chosen.length ? `${chosen.length} of ${items.length} selected` : "Select all"}</span></div>
        <div className="card list">{items.map(p => {
          const rows = picked(p), sum = rows.reduce((n, a) => n + BigInt(a.amountUsd6), 0n), first = p.receipt?.items[0];
          return <div key={p.id} className="rv-row">
            <Tick on={on(p) && !!rows.length} disabled={at !== null || !rows.length} label={`Include ${first ?? p.face.shop}`} onChange={x => setTicks(t => ({ ...t, [p.id]: x }))} />
            <button className="iv-open" disabled={at !== null} onClick={() => navigate(`/add/${p.id}`)}>
              <ShopIcon face={p.face} item={first} />
              <span className="row-main"><span className="row-title">{p.face.shop || first || "Purchase"}</span><span className="row-sub">{[p.items > 1 ? `${p.items} items` : p.face.shop ? first : "", fullWhen(undefined, p.receipt?.date)].filter(Boolean).join(" · ")}</span>
                {p.status === "needs_review" ? <span className="row-sub wrap warn-text">Not sure about a company. Check it first</span> : p.status === "not_listed" && <span className="row-sub">Goes to your fallback</span>}</span>
              <span className="row-end"><span className="row-value">{fmtUsd6(sum)}</span><span className="row-sub">of {fmtUsd6(p.receipt?.amountUsd6)}</span></span><ChevronRight size={18} className="soft" />
            </button>
          </div>;
        })}</div>
      </div>
      <aside className="card rv-sum" aria-label="What goes in your jars">
        <p className="micro">Set aside in total</p>
        <Money cents={centsOf(total)} className="amount-total" />
        <p className="sub">{chosen.length ? `From ${many(chosen.length, "purchase")}, in ${many(jars.length, "jar")}` : "Tick the purchases you want"}</p>
        {!!jars.length && <>
          <div className="splitbar" aria-hidden="true">{jars.map(j => <span key={j.assetId} className={`tone-bg-${toneFor(j.assetId)}`} style={{ flexGrow: Number(j.usd6) }} />)}</div>
          <ul className="rv-jars">{jars.map(j => <li key={j.assetId}><Monogram name={assetName(j.assetId, j.name)} icon={j.icon} tone={toneFor(j.assetId)} size={32} /><span className="row-main"><span className="row-title clip">{assetName(j.assetId, j.name)}</span>{j.from > 1 && <span className="row-sub">from {j.from} purchases</span>}</span><span className="row-value">{fmtUsd6(j.usd6)}</span></li>)}</ul>
        </>}
        <div className="dock">{at !== null ? <button className="button primary full lg" disabled><Spinner /> Saving {at + 1} of {chosen.length}…</button>
          : chosen.length ? <ConfirmAction key={chosen.length} label={`Put ${fmtUsd(centsOf(total))} in ${many(jars.length, "jar")}`} onConfirm={go} />
          : <button className="button primary full lg" disabled><ColorIcon name="jars" size={22} /> Pick a purchase first</button>}</div>
        <p className="fineprint"><ShieldCheck size={14} /> This sets money aside. Nothing is bought until you approve it in Jars.</p>
      </aside>
    </div>}
  </div>;
}

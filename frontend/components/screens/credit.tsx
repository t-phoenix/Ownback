"use client";

/** AI credit: what it costs before it runs, paying for it in USDC, and the history (docs/22 § Money rules). */
import { useCallback, useEffect, useState } from "react";
import { CircleCheck, CircleStop, ExternalLink, Lock, TriangleAlert } from "lucide-react";
import { useApp } from "../app-context";
import { useSession } from "../session-context";
import { ConfirmAction, Sheet, Spinner } from "../ui";
import { Empty, ErrorState, Skeleton } from "../states";
import { api, ApiError, type AiJob, type AiQuote, type AiScope } from "../../lib/api";
import { refreshAll, useApi } from "../../lib/use-api";
import { errorCopy } from "../../lib/copy";
import { isArcSendCalls } from "../../lib/arc-guard";
import { signAction } from "../../lib/sign-action";
import { ARC_TX_URL } from "../../lib/wallet-send";
import { fmtTiny, fmtUsd6 } from "../../lib/money";
import { FlowHead } from "./home";

const TREASURY = process.env.NEXT_PUBLIC_OWNBACK_TREASURY_EVM ?? "";
const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : (e as { code?: string })?.code);
const pendingKey = (wallet: string) => `ob:credit:tx:${wallet.toLowerCase()}`;
const pendingTx = (wallet: string) => { try { return localStorage.getItem(pendingKey(wallet)); } catch { return null; } };
const setPendingTx = (wallet: string, hash: string | null) => { try { if (hash) localStorage.setItem(pendingKey(wallet), hash); else localStorage.removeItem(pendingKey(wallet)); } catch { /* blocked */ } };

/** Tells the server about a payment already sent. The hash stays on the device until the server has counted it, so a closed tab never loses money. */
async function claim(wallet: string, hash: string) {
  for (let i = 0; ; i++) {
    try { await api.aiTopupConfirm(hash); setPendingTx(wallet, null); return; }
    catch (e) {
      if (["VALIDATION", "TX_REVERTED"].includes(codeOf(e) ?? "")) { setPendingTx(wallet, null); throw e; } // never going to count
      if (i >= 4) throw e;
      await new Promise(r => setTimeout(r, 2_000));
    }
  }
}

async function pay(wallet: string, usd6: string) {
  const sent = pendingTx(wallet);
  if (sent) return claim(wallet, sent); // one is already on its way: count that, never send a second
  const r = await api.aiTopup(usd6);
  // Only ever sign one USDC transfer of this amount to the treasury address built into the app, whatever the server says.
  if (!TREASURY || r.action.kind !== "evm_calls" || !isArcSendCalls(r.action.calls, TREASURY, BigInt(usd6))) throw Object.assign(new Error("CHALLENGE_FAILED"), { code: "CHALLENGE_FAILED" });
  const s = await signAction(r.action, { onStep: u => { if (u.txHash) setPendingTx(wallet, u.txHash); } });
  if (!s.txHash) throw Object.assign(new Error("CHALLENGE_FAILED"), { code: "CHALLENGE_FAILED" });
  await claim(wallet, s.txHash);
}

function payError(e: unknown, wallet: string) {
  const code = codeOf(e);
  if (code === "TX_REVERTED") { setPendingTx(wallet, null); return "The payment didn't go through. No credit was bought."; }
  if (pendingTx(wallet)) return "Your payment was sent and is still being confirmed. Don't pay again: we'll add the credit as soon as it lands.";
  if (code === "INSUFFICIENT_FREE") return "Not enough free USDC on Arc. Add funds, or pick a smaller amount.";
  if (code === "FEATURE_OFF") return "Buying credit isn't open yet.";
  return "Nothing was paid. Try again.";
}

const what = { read: ["Read", "email"], match: ["Match", "purchase"], explain: ["Explain this period", ""] } as const;

/** Price first, then run: nothing is charged above the maximum shown, and only what it really cost. */
export function AiSheet({ scope, title, onClose, onDone, onReview }: { scope: AiScope | null; title: string; onClose: () => void; onDone?: (j: AiJob) => void; onReview?: () => void }) {
  const { navigate } = useApp();
  const { me } = useSession();
  const wallet = me?.evmAddress ?? "";
  const [quote, setQuote] = useState<AiQuote | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"pay" | "start" | null>(null);
  const [err, setErr] = useState("");
  const credit = useApi(scope ? "ai:credit" : null, api.aiCredit);
  const job = useJob(jobId);

  const load = useCallback(async (s: AiScope) => {
    setErr(""); setQuote(null);
    try { setQuote(await api.aiQuote(s)); } catch (e) { setErr(errorCopy(codeOf(e))); }
  }, []);
  useEffect(() => { setJobId(null); setBusy(null); if (scope) void load(scope); }, [scope, load]);
  useEffect(() => { if (job && job.status !== "running") { refreshAll(); onDone?.(job); } }, [job?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!scope) return null;
  const start = async () => {
    if (!quote || busy) return;
    setBusy("start"); setErr("");
    try { setJobId((await api.aiStart(scope, quote.maxUsd6)).jobId); }
    catch (e) { if (codeOf(e) === "QUOTE_EXPIRED") await load(scope); setErr(codeOf(e) === "QUOTE_EXPIRED" ? "The price changed. Check it and go again." : errorCopy(codeOf(e))); }
    setBusy(null);
  };
  const topup = async () => {
    if (!quote || busy) return;
    setBusy("pay"); setErr("");
    try { await pay(wallet, quote.payUsd6); credit.reload(); await load(scope); }
    catch (e) { setErr(payError(e, wallet)); }
    setBusy(null);
  };
  const short = quote && quote.shortUsd6 !== "0";
  const [verb, noun] = what[scope.kind];
  return <Sheet open title={title} onClose={onClose}>
    {jobId ? <JobProgress job={job} onClose={onClose} onReview={onReview} /> : <>
      {!quote && !err && <div aria-busy="true"><Skeleton h={150} /><Skeleton h={48} r={99} mt={22} /></div>}
      {quote && quote.count === 0 && <p className="sub">Nothing here needs this.</p>}
      {quote && quote.count > 0 && <>
        {scope.kind === "match" && <p className="sub">We find the companies behind {quote.products && quote.products > 1 ? `all ${quote.products} items on ${quote.count > 1 ? `these ${quote.count} invoices` : "this invoice"}` : quote.count > 1 ? `these ${quote.count} purchases` : "this purchase"}. Nothing goes into a jar until you approve it.</p>}
        {scope.kind === "read" && <p className="sub gm-private"><Lock size={15} /> <span>A private AI opens these emails once, keeps the shop, items and amounts, and forgets the rest.</span></p>}
        <dl className="gm-facts">
          <div><dt>{noun ? `${verb} ${quote.count} ${noun}${quote.count > 1 ? "s" : ""}` : verb}{quote.products && quote.products > quote.count ? ` · ${quote.products} items` : ""}</dt><dd>{BigInt(quote.estUsd6) < 10_000n ? "" : "about "}{fmtTiny(quote.estUsd6)}</dd></div>
          <div><dt>Never more than</dt><dd>{fmtTiny(quote.maxUsd6, true)}</dd></div>
          <div><dt>Your AI credit</dt><dd>{fmtTiny(quote.creditUsd6)}</dd></div>
        </dl>
        <p className="fineprint">You're charged what it really costs, up to the maximum. Anything that can't be read is free.</p>
        {short && !credit.data?.canPay && <p className="error">This needs more credit than you have, and buying credit isn't open yet. Pick fewer.</p>}
        <div className="dock">
          {!short ? <button className="button primary full" disabled={!!busy} onClick={start}>{busy ? <Spinner /> : null} {verb}{noun ? ` ${quote.count}` : ""}</button>
            : credit.data?.canPay && (busy ? <button className="button primary full" disabled><Spinner /> Paying…</button> : <ConfirmAction label={`Pay ${fmtUsd6(quote.payUsd6)} for credit`} onConfirm={topup} />)}
          {short && <button className="button quiet full" onClick={() => navigate("/credit")}>See AI credit</button>}
        </div>
      </>}
    </>}
    {err && <p className="error" role="alert">{err}</p>}
    {err && !quote && <button className="button quiet full" onClick={() => load(scope)}>Try again</button>}
  </Sheet>;
}

/** Follows a running job. A missed poll is ignored; the next one catches up. */
export function useJob(id: string | null) {
  const [job, setJob] = useState<AiJob | null>(null);
  useEffect(() => {
    setJob(null);
    if (!id) return;
    let live = true, t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const j = await api.aiJob(id).catch(() => null);
      if (!live) return;
      if (j) setJob(j);
      if (!j || j.status === "running") t = setTimeout(tick, 1_500);
    };
    void tick();
    return () => { live = false; clearTimeout(t); };
  }, [id]);
  return job;
}

const doing = { read: "Reading your emails", match: "Finding who’s behind it", explain: "Writing your summary" } as const;

/** One look for every AI task: what it's doing, how far along, and what it has cost so far. */
export function JobProgress({ job, onClose, onReview }: { job: AiJob | null; onClose?: () => void; onReview?: () => void }) {
  const [stopping, setStopping] = useState(false);
  if (!job) return <Skeleton h={150} />;
  const at = job.done + job.failed, running = job.status === "running", broke = job.status === "failed", lone = job.total <= 1;
  const head = running ? doing[job.kind] : job.status === "stopped" ? "Stopped" : broke ? "This stopped early" : !job.done && job.failed ? "It couldn’t be read" : "All done";
  const pct = Math.round((100 * at) / Math.max(1, job.total));
  return <div className="gm-job">
    <div className="gm-job-head">
      <span className={`mini-icon ${broke ? "warn" : ""}`}>{running ? <Spinner size={22} /> : broke ? <TriangleAlert size={20} /> : job.status === "stopped" ? <CircleStop size={20} /> : <CircleCheck size={20} />}</span>
      <div className="row-main"><strong role="status">{head}</strong><span className="row-sub wrap">{running ? "You can leave this page; it carries on." : broke ? "The AI service had trouble. What you didn’t use is back in your credit." : "Only what it really cost was taken from your credit."}</span></div>
      {!lone && <span className="gm-pct">{pct}%</span>}
    </div>
    {running && lone ? <div className="gm-meter" role="progressbar" aria-label={head} /> : <progress max={Math.max(1, job.total)} value={at} aria-label={head} />}
    <dl className="gm-stats">
      {!lone && <div><dt>Done</dt><dd>{job.done.toLocaleString()} <small>of {job.total.toLocaleString()}</small></dd></div>}
      {!lone && job.failed > 0 && <div><dt>Couldn’t read</dt><dd>{job.failed.toLocaleString()} <small>free</small></dd></div>}
      <div><dt>{running ? "Cost so far" : "It cost"}</dt><dd>{fmtTiny(job.spentUsd6)}</dd></div>
    </dl>
    {(running || onClose) && <div className="dock">
      {running && <button className="button quiet full" disabled={stopping} onClick={async () => { setStopping(true); await api.aiStop(job.id).catch(() => setStopping(false)); }}>{stopping ? <><Spinner /> Stopping…</> : "Stop"}</button>}
      {!running && onReview && job.done > 0 && <button className="button primary full" onClick={() => { onClose?.(); onReview(); }}>Review {job.done > 1 ? `these ${job.done}` : "it"}</button>}
      {!running && onClose && <button className={`button full ${onReview && job.done > 0 ? "quiet" : "primary"}`} onClick={onClose}>Done</button>}
    </div>}
  </div>;
}

const AMOUNTS = ["1000000", "4000000", "10000000"];
const kinds = { grant: "Free credit", topup: "Credit bought", fee: "Ownback fee", charge: "AI used", refund: "Credit back" } as const;

export function Credit() {
  const { notify } = useApp();
  const { me } = useSession();
  const wallet = me?.evmAddress ?? "";
  const credit = useApi("ai:credit", api.aiCredit);
  const [usd6, setUsd6] = useState(AMOUNTS[1]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const d = credit.data;
  const { reload } = credit;

  // A payment sent earlier but never counted (tab closed, network dropped).
  useEffect(() => {
    const hash = wallet ? pendingTx(wallet) : null;
    if (!hash) return;
    let live = true;
    claim(wallet, hash).then(() => { if (live) { notify("Your credit was added"); reload(); } }, e => { if (live) setErr(payError(e, wallet)); });
    return () => { live = false; };
  }, [wallet, notify, reload]);

  const buy = async () => {
    if (busy) return;
    if (pendingTx(wallet)) { setErr("Your last payment is still being confirmed. Wait for it before paying again."); return; }
    setBusy(true); setErr("");
    try { await pay(wallet, usd6); notify("Credit added"); refreshAll(); } catch (e) { setErr(payError(e, wallet)); }
    setBusy(false);
  };
  const fee = d ? (BigInt(usd6) * BigInt(d.feeBps)) / 10_000n : 0n;
  return <div className="page narrow">
    <FlowHead title="AI credit" back="/settings" />
    <ErrorState error={credit.error} onRetry={credit.reload} />
    {!d && !credit.error && <div aria-busy="true"><Skeleton h={130} /><Skeleton h={250} mt={28} /></div>}
    {d && <>
      <section className="card gm-balance">
        <p className="micro">You have</p>
        <p className="gm-big">{fmtTiny(d.availableUsd6)}</p>
        <p className="sub">{d.covers.read > 0 ? `Enough to read about ${d.covers.read.toLocaleString()} invoice${d.covers.read === 1 ? "" : "s"}.` : "Not enough to read an invoice yet."}{d.reservedUsd6 !== "0" ? ` ${fmtTiny(d.reservedUsd6)} is set aside for a job that's running.` : ""}</p>
      </section>
      {d.job && <section className="card gm-pad"><RunningJob id={d.job.id} onDone={credit.reload} /></section>}
      <section className="block"><p className="micro">Buy credit</p>
        {!d.canPay ? <p className="sub">Buying credit isn't open yet. Your free credit works.</p> : <div className="card gm-pad">
          <div className="segmented" role="radiogroup" aria-label="Amount">{AMOUNTS.map(a => <button key={a} role="radio" aria-checked={a === usd6} className={a === usd6 ? "on" : ""} disabled={busy} onClick={() => setUsd6(a)}>{fmtUsd6(a).replace(".00", "")}</button>)}</div>
          <dl className="gm-facts">
            <div><dt>Credit you get</dt><dd>{fmtUsd6(BigInt(usd6) - fee)}</dd></div>
            <div><dt>Ownback fee</dt><dd>{fmtUsd6(fee)}</dd></div>
          </dl>
          {busy ? <button className="button primary full" disabled><Spinner /> Paying…</button> : <ConfirmAction label={`Pay ${fmtUsd6(usd6)} in USDC`} onConfirm={buy} />}
          <p className="fineprint">One payment, no subscription. Paid from your USDC on Arc after you approve it in your wallet. Credit doesn't expire.</p>
        </div>}
        {err && <p className="error" role="alert">{err}</p>}
      </section>
      <section className="block"><p className="micro">History</p>
        {!d.history.length ? <Empty title="Nothing yet" /> : <div className="card list">{d.history.map(h => <div key={h.id} className="row">
          <span className="row-main"><span className="row-title">{kinds[h.kind]}</span><span className="row-sub">{new Date(h.at).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}{h.txHash && <> · <a href={ARC_TX_URL(h.txHash)} target="_blank" rel="noreferrer">Payment <ExternalLink size={12} /></a></>}</span></span>
          <span className="row-value">{h.usd6.startsWith("-") ? `−${fmtTiny(h.usd6.slice(1))}` : `+${fmtTiny(h.usd6)}`}</span>
        </div>)}</div>}
      </section>
    </>}
  </div>;
}

export function RunningJob({ id, onDone }: { id: string; onDone: (j: AiJob) => void }) {
  const job = useJob(id);
  useEffect(() => { if (job && job.status !== "running") onDone(job); }, [job?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  return <JobProgress job={job} />;
}

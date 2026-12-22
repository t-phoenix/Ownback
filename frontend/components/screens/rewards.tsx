"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Copy, ExternalLink, Lock, RefreshCw } from "lucide-react";
import { useApp } from "../app-context";
import { useSession } from "../session-context";
import { ColorIcon } from "../color-icon";
import { KIND_ICON } from "../rewards-card";
import { Empty, ErrorState, Skeleton, SkeletonList } from "../states";
import { Ring, Sheet, Spinner, haptic } from "../ui";
import { useApi, refreshAll } from "../../lib/use-api";
import { api, ApiError, type RewardBoard, type RewardCampaign, type RewardEntry, type RewardHold, type RewardRedemption, type Rewards as Page } from "../../lib/api";
import { errorCopy, rewardReason } from "../../lib/copy";
import { fmtUsd6 } from "../../lib/money";
import { dipOf, fmtPts, holdDone, holdLeft, holdPct, keptGoal, limitText, ptsToUsd6, redeemAmount, todoOf, waitingOnX } from "../../lib/rewards";

const STEP = { like: ["Like", "I liked it"], repost: ["Repost", "I reposted it"], reply: ["Comment", "I commented"] } as const;
const say = (e: unknown) => (e instanceof ApiError ? (e.code === "VALIDATION" ? "Check what you entered and try again." : errorCopy(e.code, e.details as { reason?: string })) : errorCopy(undefined));
const day = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
const when = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function Rewards() {
  const { notify } = useApp();
  const { privyToken, xUsername, linkX } = useSession();
  const page = useApi("rewards", api.rewards);
  const d = page.data;
  const sending = d?.redemptions.some(r => r.state === "sending");
  const [redeeming, setRedeeming] = useState(false);
  const [board, setBoard] = useState(false);
  const [xError, setXError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const reload = page.reload;

  // Opening the page books new receipts and buys, and reads the balance at most once an hour.
  useEffect(() => { api.rewardsRefresh().then(r => { if (r.changed) reload(); }, () => { /* the page itself shows any error */ }); }, [reload]);
  useEffect(() => { if (!sending) return; const t = setInterval(reload, 6_000); return () => clearInterval(t); }, [sending, reload]);

  // X can take a moment to show a follow or a like: look again while one is waiting, for ten minutes at most.
  const waiting = !!d && waitingOnX(d);
  useEffect(() => { if (!waiting) return; let n = 0; const t = setInterval(() => { if (document.visibilityState === "visible" && n++ < 30) reload(); }, 20_000); return () => clearInterval(t); }, [waiting, reload]);
  // Every point that arrives says so, whichever task it came from.
  const earned = d?.totals.earnedPoints, before = useRef(earned);
  useEffect(() => {
    if (earned === undefined) return;
    const more = BigInt(earned) - BigInt(before.current ?? earned);
    before.current = earned;
    if (more > 0n) { haptic([8, 40, 12]); notify(`+${fmtPts(more)} points added`); }
  }, [earned, notify]);

  const token = async () => { const t = await privyToken?.(); if (!t) throw new ApiError("AUTH_INVALID", 401); return t; };

  // Back from X: Privy knows the account now, so save it here too. Once per visit; Connect tries again.
  const saveX = async () => {
    setLinking(true); setXError(null);
    try { await api.rewardsLinkX(await token()); notify("X connected"); await reload(); } catch (e) { setXError(say(e)); } finally { setLinking(false); }
  };
  const tried = useRef(false);
  const needsX = !!d && !d.x && !!xUsername;
  useEffect(() => { if (needsX && !tried.current) { tried.current = true; void saveX(); } });
  const connect = () => { const failed = () => setXError("X didn't connect. Try again."); setXError(null); if (xUsername) void saveX(); else if (linkX) linkX(failed); else failed(); };

  if (!d) return <div className="page">
    <Head />
    {page.error ? <ErrorState error={page.error} onRetry={reload} /> : <div aria-busy="true" aria-label="Loading rewards"><Skeleton h={210} r={28} /><Skeleton h={84} mt={14} /><div className="block"><SkeletonList rows={4} /></div></div>}
  </div>;

  const hot = d.campaigns.filter(c => c.holds.length > 0);
  const idle = (c: RewardCampaign) => Number(todoOf(c, !!d.x) === "none"); // done, full or paused: below what can still be earned
  const rest = d.campaigns.filter(c => !c.holds.length).sort((a, b) => idle(a) - idle(b));
  return <div className="page">
    <Head />
    <ErrorState error={page.error} onRetry={reload} />
    {d.blocked && <p className="rw-note warn" role="status"><Lock size={16} /> {rewardReason.blocked}</p>}
    <Hero d={d} onRedeem={() => setRedeeming(true)} />
    <Redemptions rows={d.redemptions} token={token} />
    <Totals d={d} />

    <div className="two-col rw-cols">
      <div>
        {hot.length > 0 && <section className="block" aria-labelledby="rw-hot"><h2 id="rw-hot" className="h-section">In progress</h2>
          {hot.flatMap(c => c.holds.map(h => <HoldCard key={h.claimId} c={c} h={h} onChecked={reload} />))}
        </section>}
        <section className="block" aria-labelledby="rw-earn"><h2 id="rw-earn" className="h-section">Earn points</h2>
          {xError && <div className="error-state" role="alert"><span>{xError}</span><button className="button quiet sm" onClick={connect}><RefreshCw size={14} /> Try again</button></div>}
          {rest.length === 0 && hot.length === 0 ? <Empty title="Nothing to earn yet" body="New ways to earn show up here." />
            : <div className="card list rw-list">{rest.map(c => <CampaignRow key={c.id} c={c} hasX={!!d.x} code={d.inviteCode} linking={linking} onConnect={connect} onDone={reload} />)}</div>}
          {d.x && <p className="sub rw-foot">X connected: @{d.x.username}</p>}
        </section>
      </div>
      <div>
        {d.campaigns.some(c => c.kind === "referral") && <Invite code={d.inviteCode} friends={d.friends} />}
        {d.leaderboard && <Board b={d.leaderboard} onAll={() => setBoard(true)} />}
        <History stamp={JSON.stringify(d.totals)} />
        <How d={d} />
      </div>
    </div>

    <RedeemSheet open={redeeming} onClose={() => setRedeeming(false)} d={d} token={token} onDone={refreshAll} />
    <BoardSheet open={board} onClose={() => setBoard(false)} />
  </div>;
}

const Head = () => <header className="page-head"><div><p className="kicker">Points you can turn into dollars</p><h1 className="h-page">Rewards</h1></div></header>;

function Hero({ d, onRedeem }: { d: Page; onRedeem: () => void }) {
  const have = BigInt(d.totals.redeemablePoints), min = BigInt(d.minRedeemPoints);
  const enough = have >= min;
  return <section className="vault rw-hero" aria-label="Your points">
    <span className="vault-label">Points balance{d.tier && <span className="rw-tier">{d.tier.name} · {d.tier.multBps / 10_000}×</span>}</span>
    <strong className="vault-number">{fmtPts(d.totals.balancePoints)}</strong>
    <span className="vault-legend"><span>Worth <b>{fmtUsd6(ptsToUsd6(d.totals.redeemablePoints))}</b></span><span>Being checked <b>{fmtPts(d.totals.pendingPoints)}</b></span></span>
    {!enough && <span className="rw-min"><span className="vault-split" role="img" aria-label={`${fmtPts(have)} of ${fmtPts(min)} points`}><span style={{ width: `${Number((have * 100n) / min)}%` }} /></span><span>{fmtPts(min - have)} more to redeem {fmtUsd6(ptsToUsd6(min))}</span></span>}
    <button className="button primary full" disabled={!enough || !d.redeemOpen || d.blocked} onClick={onRedeem}>{d.redeemOpen ? "Redeem for USDC" : "Redeeming opens soon"}</button>
  </section>;
}

function Totals({ d }: { d: Page }) {
  const t = d.totals;
  const rows: [string, string][] = [
    ["Total earned", `${fmtPts(t.earnedPoints)} pts`], ["Can redeem now", `${fmtPts(t.redeemablePoints)} pts`], ["Total redeemed", `${fmtPts(t.redeemedPoints)} pts`],
    ["In review", fmtUsd6(t.reviewUsd6)], ["USDC to claim", fmtUsd6(t.toClaimUsd6)], ["USDC claimed", fmtUsd6(t.claimedUsd6)],
  ];
  return <dl className="card rw-totals">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

/** Approved money waits for a tap; everything else explains itself. */
function Redemptions({ rows, token }: { rows: RewardRedemption[]; token: () => Promise<string> }) {
  const { notify } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!rows.length) return null;
  const claim = async (id: string) => {
    setBusy(id); setError(null);
    try { const r = await api.rewardsCollect(id, await token()); haptic([8, 40, 12]); notify(r.state === "claimed" ? `${fmtUsd6(r.usd6)} is in your wallet` : "On its way"); refreshAll(); }
    catch (e) { setError(say(e)); } finally { setBusy(null); }
  };
  const TEXT = { review: "A person checks this first", claimable: "Ready. Goes to your Arc wallet", sending: "On its way to your Arc wallet", claimed: "", rejected: "" };
  return <section className="block" aria-label="Your redemptions">
    <div className="card list">{rows.map(r => <div key={r.id} className="row">
      <ColorIcon name="funds" size={40} />
      <span className="row-main"><span className="row-title">{fmtUsd6(r.usd6)}</span><span className="row-sub wrap">{TEXT[r.state]}</span></span>
      {r.state === "claimable" ? <button className="button primary sm" disabled={!!busy} onClick={() => claim(r.id)}>{busy === r.id ? <><Spinner /> Claiming</> : "Claim"}</button>
        : <span className="state-chip fill">{r.state === "sending" ? <><Spinner size={12} /> Sending</> : "In review"}</span>}
    </div>)}</div>
    {error && <p className="rw-error" role="alert">{error}</p>}
  </section>;
}

function HoldCard({ c, h, onChecked }: { c: RewardCampaign; h: RewardHold; onChecked: () => Promise<void> }) {
  const { navigate } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = async () => { setBusy(true); setError(null); try { await api.rewardsRefresh(true); await onChecked(); } catch (e) { setError(say(e)); } finally { setBusy(false); } };
  const pct = holdPct(h);
  const low = h.state === "below" || h.state === "waiting";
  const dip = c.kind === "hold" ? dipOf(h) : null;
  return <article className={`card rw-hold ${h.state === "below" || dip ? "low" : ""}`}>
    <div className="rw-hold-top">
      <Ring value={pct} size={56} stroke={5} label={`${pct}% done`}><b>{pct}%</b></Ring>
      <div className="row-main"><strong className="row-title">{c.kind === "referral" ? "A friend you invited" : c.title}</strong><span className="row-sub wrap">{c.kind === "buy_keep" ? `${h.asset} · ` : ""}{holdDone(h)}{h.state === "active" ? ` · ${holdLeft(h)}` : ""}</span></div>
      <span className="rw-pts">+{fmtPts(h.points ?? c.points)}</span>
    </div>
    {h.minUsd6 && c.kind === "hold" && <dl className="rw-hold-facts"><div><dt>Your portfolio</dt><dd>{h.valueUsd6 ? fmtUsd6(h.valueUsd6) : "Checking"}</dd></div><div><dt>Keep at least</dt><dd>{fmtUsd6(h.minUsd6)}</dd></div><div><dt>{h.finishAt && !dip ? "Finishes" : "Status"}</dt><dd>{dip ? "Checking again" : h.finishAt ? when(h.finishAt) : h.state === "below" ? "Paused" : "Not started"}</dd></div></dl>}
    {c.kind !== "referral" && keptGoal(c, h) && <p className="sub rw-checked">This task got harder after you started. Yours stays as it was.</p>}
    {low && c.kind === "hold" && <div className="rw-topup" role="status">
      <span>{h.valueUsd6 === undefined ? "We're reading your balance." : h.state === "below" ? <>Add <b>{fmtUsd6(h.addUsd6)}</b>{h.topUpBy ? <> by {when(h.topUpBy)}</> : null} to keep your progress.</> : <>{h.addUsd6 === "0" ? "You have enough. The clock starts at the next check." : <>Add <b>{fmtUsd6(h.addUsd6)}</b> and the clock starts.</>}</>}</span>
      {!!h.addUsd6 && h.addUsd6 !== "0" && <button className="button primary sm" onClick={() => navigate("/funds")}>Top up</button>}
    </div>}
    {dip && <div className="rw-topup" role="status"><span>You&apos;re <b>{fmtUsd6(dip)}</b> under the minimum. We look again within 30 minutes, then the clock pauses.</span><button className="button primary sm" onClick={() => navigate("/funds")}>Top up</button></div>}
    {low && c.kind === "buy_keep" && <p className="rw-topup">You hold less than you bought{h.topUpBy ? `. Buy it back by ${when(h.topUpBy)} to keep this` : ""}.</p>}
    {low && c.kind === "referral" && <p className="sub">Counts once they keep {fmtUsd6(h.minUsd6)} and add a receipt.</p>}
    {(low || dip) && c.kind !== "referral" ? <div className="btn-row rw-again"><button className="button quiet sm" disabled={busy} onClick={check}>{busy ? <><Spinner /> Checking</> : <><RefreshCw size={14} /> Check again</>}</button>{h.checkedAt && <span className="sub">Last checked {when(h.checkedAt)}</span>}</div>
      : h.checkedAt && <p className="sub rw-checked">Last checked {when(h.checkedAt)}</p>}
    {error && <p className="rw-error" role="alert">{error}</p>}
  </article>;
}

const STATUS = { paused: "Paused", ended: "Ended", soon: "Soon", full: "Full", live: "" };
const MINE = { pending: "Checking", review: "In review", approved: "Done", rejected: "Not approved" };

function CampaignRow({ c, hasX, code, linking, onConnect, onDone }: { c: RewardCampaign; hasX: boolean; code: string; linking: boolean; onConnect: () => void; onDone: () => Promise<void> }) {
  const { navigate, notify } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ text: string; again?: () => void } | null>(null);
  const [url, setUrl] = useState("");
  const share = useShare(code);
  const todo = todoOf(c, hasX);
  // Points that arrive announce themselves on the page; here we only say what happens next.
  const act = async (key: string, body: { action?: string; url?: string; auto?: boolean } = {}) => {
    setBusy(key); setError(null);
    try {
      const { state } = await api.rewardsClaim(c.id, body);
      if (state !== "none") { haptic(8); if (state !== "approved") notify(c.kind === "hold" ? "Started" : state === "review" ? "Sent. A person checks it" : "Not on X yet. We keep looking"); }
      setUrl(""); await onDone();
    } catch (e) {
      if (body.auto) return; // they didn't ask for this look; the button is still there
      const closed = e instanceof ApiError && e.code === "REWARD_UNAVAILABLE"; // trying again can't help: show the task as it is now
      setError({ text: say(e), ...(closed || key === "link" ? {} : { again: () => void act(key, body) }) });
      if (closed) await onDone();
    } finally { setBusy(null); }
  };
  // Coming back from X: look by ourselves, so most people never tap "I followed".
  const away = useRef(false), look = useRef(() => {});
  look.current = () => { if (away.current && document.visibilityState === "visible") { away.current = false; void act("auto", { auto: true }); } };
  useEffect(() => { const f = () => look.current(); document.addEventListener("visibilitychange", f); window.addEventListener("focus", f); return () => { document.removeEventListener("visibilitychange", f); window.removeEventListener("focus", f); }; }, []);
  const toX = { target: "_blank", rel: "noreferrer noopener", onClick: () => { away.current = true; } } as const;
  const retry = c.mine?.state === "rejected";
  const facts = [c.minUsd6 && `${fmtUsd6(c.minUsd6)} for ${c.days} days`, limitText(c.limit), c.limit.per !== "once" && c.limit.used > 0 && `${c.limit.used} done`, c.tierBonus && "Tier bonus", c.endsAt && `Ends ${day(c.endsAt)}`, c.startsAt && `Starts ${day(c.startsAt)}`].filter(Boolean).join(" · ");
  const chip = c.status !== "live" ? STATUS[c.status] : c.mine && (todo === "none" || todo === "recheck") ? MINE[c.mine.state] : "";
  const stepsOn = c.steps && hasX && (c.status === "live" || c.steps.some(s => s.state));
  const why = c.mine && c.mine.state !== "approved" && c.mine.reason ? rewardReason[c.mine.reason] ?? c.mine.reason : null;
  return <div className={`rw-item ${c.status !== "live" ? "off" : ""}`}>
    <ColorIcon name={KIND_ICON[c.kind]} size={40} />
    <div className="rw-body">
      <div className="rw-title"><strong>{c.title}</strong><span className="rw-pts">{c.steps ? "up to " : "+"}{fmtPts(c.points)}</span></div>
      {c.body && <p className="sub">{c.body}</p>}
      <p className="rw-facts">{facts}</p>
      {c.spots && <div className="rw-spots"><span className="rw-bar" role="img" aria-label={`${c.spots.max - c.spots.left} of ${c.spots.max} spots taken`}><i style={{ width: `${Math.round(((c.spots.max - c.spots.left) * 100) / c.spots.max)}%` }} /></span><span>{fmtPts(c.spots.left)} of {fmtPts(c.spots.max)} spots left</span></div>}
      {!!c.earnedPoints && c.earnedPoints !== "0" && <p className="rw-won"><Check size={14} /> {fmtPts(c.earnedPoints)} points earned</p>}
      {why && <p className="rw-why">{why}</p>}

      {todo === "connect" && <button className="button secondary sm" disabled={linking} onClick={onConnect}>{linking ? <><Spinner /> Connecting</> : "Connect X"}</button>}
      {todo === "start" && <button className="button primary sm" disabled={!!busy} onClick={() => act("start")}>{busy ? <><Spinner /> Starting</> : retry ? "Start again" : "Start"}</button>}
      {todo === "follow" && <div className="btn-row rw-actions"><a className="button secondary sm" href={`https://x.com/${c.handle}`} {...toX}>Open @{c.handle} <ExternalLink size={14} /></a><button className="button quiet sm" disabled={!!busy} onClick={() => act("follow")}>{busy ? <><Spinner /> Checking</> : retry ? "Try again" : "I followed"}</button></div>}
      {todo === "recheck" && <div className="btn-row rw-actions"><a className="button secondary sm" href={`https://x.com/${c.handle}`} {...toX}>Open @{c.handle} <ExternalLink size={14} /></a><button className="button quiet sm" disabled={!!busy} onClick={() => act("follow")}>{busy ? <><Spinner /> Checking</> : "Check again"}</button></div>}
      {todo === "auto" && c.kind === "receipt_add" && <button className="button secondary sm" onClick={() => navigate("/add")}>Add a receipt</button>}
      {todo === "auto" && c.kind === "buy_keep" && <button className="button secondary sm" onClick={() => navigate("/jars")}>See your jars</button>}
      {todo === "auto" && c.kind === "referral" && <button className="button secondary sm" onClick={share}><Copy size={14} /> Share your link</button>}
      {c.steps && stepsOn && <>
        <a className="button secondary sm" href={c.postUrl} {...toX}>Open the post <ExternalLink size={14} /></a>
        <ul className="rw-steps">{c.steps.map(s => <li key={s.action}><span>{STEP[s.action][0]} <em>+{fmtPts(s.points)}</em>{s.reason && s.state !== "approved" && <small className="rw-why">{rewardReason[s.reason] ?? s.reason}</small>}</span>
          {s.state === "approved" || s.state === "review" || c.status !== "live" ? s.state && <span className={`state-chip ${s.state === "approved" ? "good" : "fill"}`}>{s.state === "approved" && <Check size={12} />} {MINE[s.state]}</span>
            : <button className="button quiet sm" disabled={!!busy} onClick={() => act(s.action, { action: s.action })}>{busy === s.action || busy === "auto" ? <><Spinner /> Checking</> : s.state === "pending" ? "Check again" : s.state === "rejected" ? "Try again" : STEP[s.action][1]}</button>}</li>)}</ul>
      </>}
      {todo === "link" && <form className="rw-link" onSubmit={e => { e.preventDefault(); void act("link", { url }); }}>
        <input type="url" inputMode="url" required placeholder="https://" aria-label={`Link for ${c.title}`} value={url} onChange={e => setUrl(e.target.value)} /><button className="button primary sm" disabled={!!busy || !url}>{busy ? <Spinner /> : null} Send</button></form>}
      {error && <div className="rw-error rw-retry" role="alert"><span>{error.text}</span>{error.again && <button className="button quiet sm" disabled={!!busy} onClick={error.again}><RefreshCw size={14} /> Try again</button>}</div>}
    </div>
    {chip && <span className={`state-chip ${chip === "Done" ? "good" : "fill"}`}>{chip}</span>}
  </div>;
}

const inviteLink = (code: string) => `${typeof location === "undefined" ? "" : location.origin}/r/${code}`;
function useShare(code: string) {
  const { notify } = useApp();
  const link = inviteLink(code);
  return async () => {
    try { if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Ownback", url: link }); else { await navigator.clipboard.writeText(link); notify("Link copied"); } }
    catch (e) { if ((e as Error).name !== "AbortError") notify("Couldn't copy. Select the link instead."); }
  };
}
function Invite({ code, friends }: { code: string; friends: number }) {
  const link = inviteLink(code), share = useShare(code);
  return <section className="block" aria-labelledby="rw-inv"><h2 id="rw-inv" className="h-section">Invite friends</h2>
    <div className="card rw-invite"><code>{link.replace(/^https?:\/\//, "")}</code><button className="button secondary sm" onClick={share}><Copy size={14} /> Share</button><p className="sub">{friends === 0 ? "Nobody joined with your link yet." : `${friends} ${friends === 1 ? "friend" : "friends"} joined with your link.`}</p></div>
  </section>;
}

const BoardRows = ({ b }: { b: RewardBoard }) => <>
  {b.rows.map(r => <li key={r.rank} className={r.me ? "me" : ""}><span className="rw-rank">{r.rank}</span><span>{r.me ? "You" : r.name}</span><b>{fmtPts(r.points)}</b></li>)}
  {b.me && !b.rows.some(r => r.me) && <li className="me gap"><span className="rw-rank">{fmtPts(b.me.rank)}</span><span>You</span><b>{fmtPts(b.me.points)}</b></li>}
</>;
function Board({ b, onAll }: { b: RewardBoard; onAll: () => void }) {
  return <section className="block" aria-labelledby="rw-board">
    <div className="block-head"><h2 id="rw-board" className="h-section">Leaderboard</h2>{b.total > b.rows.length && <button className="link" onClick={onAll}>See all <ChevronRight size={15} /></button>}</div>
    {b.rows.length === 0 ? <Empty title="No points yet" body="Be the first on the board." /> : <ol className="card rw-board"><BoardRows b={b} /></ol>}
    <p className="sub rw-foot">Names are hidden. Only you see which one is you.</p>
  </section>;
}
function BoardSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const all = useApi(open ? "rewards:board" : null, api.rewardsBoard);
  return <Sheet open={open} onClose={onClose} title="Leaderboard">
    {all.data ? <><ol className="card rw-board"><BoardRows b={all.data} /></ol><p className="sub rw-foot">Top {all.data.rows.length} of {fmtPts(all.data.total)}</p></> : all.error ? <ErrorState error={all.error} onRetry={all.reload} /> : <SkeletonList rows={6} />}
  </Sheet>;
}

const ENTRY = { earn: "Earned", adjust: "Adjusted by Ownback", redeem: "Redeemed", refund: "Points returned", claimed: "USDC claimed" };
export function HistoryRows({ items }: { items: RewardEntry[] }) {
  return <>{items.map(i => <div key={i.id} className="row">
    <span className="row-main"><span className="row-title">{i.title ?? ENTRY[i.kind]}</span><span className="row-sub wrap">{i.title ? `${ENTRY[i.kind]} · ` : ""}{when(i.at)}{i.note ? ` · ${i.note}` : ""}{i.txUrl && <> · <a href={i.txUrl} target="_blank" rel="noreferrer noopener">Proof</a></>}</span></span>
    <span className="row-end"><span className={`row-value ${i.points && !i.points.startsWith("-") ? "rw-plus" : ""}`}>{i.kind === "claimed" ? fmtUsd6(i.usd6) : `${i.points!.startsWith("-") ? "−" : "+"}${fmtPts(i.points!.replace("-", ""))}`}</span></span>
  </div>)}</>;
}
/** `stamp` changes with the totals, so a point earned or claimed shows here at once. */
function History({ stamp }: { stamp: string }) {
  const first = useApi("rewards:history", () => api.rewardsHistory());
  const reload = first.reload, shown = useRef(stamp);
  useEffect(() => { if (shown.current !== stamp) { shown.current = stamp; reload(); } }, [stamp, reload]);
  const [more, setMore] = useState<{ after: string; items: RewardEntry[]; next: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Older pages belong to the first page they were loaded after; a new first page starts over.
  const top = first.data?.items[0]?.id ?? "";
  const extra = more?.after === top ? more : null;
  const next = extra ? extra.next : first.data?.nextCursor ?? null;
  const load = async () => {
    if (!next) return;
    setBusy(true); setError(null);
    try { const p = await api.rewardsHistory(next); setMore({ after: top, items: [...(extra?.items ?? []), ...p.items], next: p.nextCursor }); } catch (e) { setError(say(e)); } finally { setBusy(false); }
  };
  return <section className="block" aria-labelledby="rw-hist"><h2 id="rw-hist" className="h-section">History</h2>
    {!first.data ? first.error ? <ErrorState error={first.error} onRetry={first.reload} /> : <SkeletonList rows={3} />
      : first.data.items.length === 0 ? <Empty title="No points yet" body="Every point you earn, redeem or claim is listed here." />
        : <div className="card list"><HistoryRows items={[...first.data.items, ...(extra?.items ?? [])]} /></div>}
    {error && <p className="rw-error" role="alert">{error}</p>}
    {next && <button className="button quiet sm rw-more" disabled={busy} onClick={load}>{busy ? <><Spinner /> Loading</> : "Show older"}</button>}
  </section>;
}

function How({ d }: { d: Page }) {
  return <section className="block"><details className="card rw-how"><summary>How it works</summary>
    <ul>
      <li><b>Points.</b> 1,000 points are worth $1. The smallest redemption is {fmtPts(d.minRedeemPoints)} points.</li>
      <li><b>Keeping money.</b> We count everything you hold: USDC on Arc and Solana, SOL and your stocks, at live prices, minus loans. The total must stay at or above the minimum.</li>
      <li><b>If it drops,</b> because you sent money out or prices fell, the clock pauses and we tell you how much to add. Top up in time and your progress stays.</li>
      <li><b>Checks.</b> Some points come at once. Others wait for a check, or for a person.</li>
      <li><b>Redeeming</b> sends USDC to your own Arc wallet, after every check passes.</li>
      {d.tiers.length > 0 && <li><b>Tiers.</b> {d.tiers.map(t => `${t.name}: average ${fmtUsd6(t.minUsd6)} over ${t.days} days, ${t.multBps / 10_000}× points`).join(". ")}. Counts where you see "Tier bonus".</li>}
    </ul></details></section>;
}

function RedeemSheet({ open, onClose, d, token, onDone }: { open: boolean; onClose: () => void; d: Page; token: () => Promise<string>; onDone: () => void }) {
  const have = d.totals.redeemablePoints;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<RewardRedemption | null>(null);
  const key = useRef<{ points: number; key: string } | null>(null);
  useEffect(() => { if (open) { setText(have); setError(null); setDone(null); key.current = null; } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const a = redeemAmount(text, have, d.minRedeemPoints);
  const go = async () => {
    if ("problem" in a) return;
    if (key.current?.points !== a.points) key.current = { points: a.points, key: crypto.randomUUID() };
    setBusy(true); setError(null);
    try { setDone(await api.rewardsRedeem(a.points, await token(), key.current.key)); haptic([8, 40, 12]); onDone(); } catch (e) { setError(say(e)); } finally { setBusy(false); }
  };
  return <Sheet open={open} onClose={onClose} title={done ? "Redeemed" : "Redeem points"}>
    {done ? <>
      <p className="rw-big">{fmtUsd6(done.usd6)}</p>
      <p className="sub">{done.state === "claimable" ? "It's ready. Tap Claim on the Rewards page to send it to your Arc wallet." : "A person checks it first. When it's approved, you'll see a Claim button and a note in Activity."}</p>
      <button className="button primary full" onClick={onClose}>Done</button>
    </> : <form onSubmit={e => { e.preventDefault(); void go(); }}>
      <label className="field">Points<input inputMode="numeric" autoComplete="off" value={text} onChange={e => setText(e.target.value)} aria-describedby="rw-redeem-note" /></label>
      <div className="chip-row"><button type="button" className="chip sm" onClick={() => setText(d.minRedeemPoints)}>{fmtPts(d.minRedeemPoints)}</button><button type="button" className="chip sm" onClick={() => setText(have)}>All {fmtPts(have)}</button></div>
      <p id="rw-redeem-note" className={"problem" in a ? "rw-error" : "rw-big"} role={"problem" in a ? "alert" : undefined}>{"problem" in a ? a.problem : `You get ${fmtUsd6(ptsToUsd6(a.points))} USDC`}</p>
      <p className="sub">Goes to your own Arc wallet. We check your sign-in, your wallet, today&apos;s limits and the rewards pool first.</p>
      {error && <p className="rw-error" role="alert">{error}</p>}
      <button className="button primary full" disabled={busy || "problem" in a}>{busy ? <><Spinner /> Checking</> : "Redeem"}</button>
    </form>}
  </Sheet>;
}

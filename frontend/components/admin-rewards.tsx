"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Eye, EyeOff, ExternalLink, Pause, Pencil, Play, Plus, RefreshCw } from "lucide-react";
import { useApp } from "./app-context";
import { ErrorState, Skeleton } from "./states";
import { Sheet, Spinner } from "./ui";
import { useApi } from "../lib/use-api";
import { api, ApiError, type AdminCampaign, type AdminCampaignInput, type AdminPersonDetail, type AdminPool, type AdminRewards as Desk, type AdminRewardSettings, type RewardKind, type RewardTier } from "../lib/api";
import { errorCopy, rewardReason } from "../lib/copy";
import { dollarsToUsd6, usd6ToDollarsInput } from "../lib/amounts";
import { centsOf, fmtUsd, fmtUsd6 } from "../lib/money";
import { fmtPts, ptsToUsd6 } from "../lib/rewards";

const TABS = [["", "Overview"], ["campaigns", "Campaigns"], ["review", "Review"], ["people", "People"], ["settings", "Settings"]] as const;
const KIND: Record<RewardKind, string> = { x_connect: "Connect X", x_follow: "Follow on X", x_engage: "Like, repost, comment on a post", receipt_add: "Add receipts", hold: "Keep money for some days", buy_keep: "Buy and keep", referral: "Invite a friend", link_review: "Send a link (reel, post)" };
type Token = () => Promise<string>;
type Send = <T = { ok: true }>(method: "POST" | "PUT", path: string, body?: unknown) => Promise<T | null>;

const dt = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const issue = (e: unknown) => {
  if (!(e instanceof ApiError)) return errorCopy(undefined);
  const d = e.details as { issues?: { path?: string | string[]; message: string }[]; reason?: string } | undefined;
  if (e.code === "VALIDATION" && d?.issues?.length) return d.issues.map(i => { const at = [i.path ?? []].flat().join("."); return !at || at.startsWith("params") ? i.message : `${at}: ${i.message}`; }).join(" · ");
  if (e.code === "REDEEM_CLOSED") return ({ no_pool: "The pool isn't ready: check its address, the payout key and the network.", paused: "The pool contract is paused. Only the owner wallet can start it again.", mismatch: "The pool paid more than our records show. Run Reconcile first." } as Record<string, string>)[d?.reason ?? ""] ?? errorCopy(e.code, d);
  if (e.code === "NOT_FOUND") return "That was already decided or doesn't exist any more. Refresh the page.";
  return errorCopy(e.code, d);
};

/** /admin/rewards (docs/20). Every number users see is set here; nothing needs a deploy. */
export function AdminRewards({ token, ready, tab = "" }: { token: Token; ready: boolean; tab?: string }) {
  const { navigate, notify } = useApp();
  const desk = useApi(ready ? "admin:rewards" : null, async () => api.adminRewards(await token()));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState(0); // bumps after each change, so the open tab reloads too
  useEffect(() => setError(null), [tab]);

  const send: Send = async (method, path, body) => {
    setBusy(path); setError(null);
    try { const r = await api.adminRewardsSend<never>(await token(), method, path, body); await desk.reload(); setSeen(n => n + 1); return r; }
    catch (e) { setError(issue(e)); return null; }
    finally { setBusy(null); }
  };
  // Back from X (/admin/rewards/x?code&state): hand the one-time code to the server, once, and take it out of the address.
  const back = useRef(false);
  useEffect(() => {
    if (tab !== "x" || !ready || back.current) return;
    back.current = true;
    const q = new URLSearchParams(location.search), code = q.get("code"), state = q.get("state");
    history.replaceState(history.state, "", "/admin/rewards/x");
    if (code && state) void send<{ username: string }>("POST", "x/finish", { code, state }).then(r => { if (r) { notify(`Connected as @${r.username}`); navigate("/admin/rewards"); } });
    else if (q.get("error")) setError("You didn't approve it on X, so nothing changed.");
  }, [tab, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = desk.data;
  const waiting = d ? d.counts.claims + d.counts.redemptions + d.counts.stuck : 0;

  return <>
    <header className="admin-head">
      <div><p className="kicker">Points and payouts</p><h1 className="admin-title">Rewards</h1></div>
      <button className="button secondary" disabled={!d || !!busy} onClick={async () => { const r = await send<{ busy: boolean }>("POST", "run"); if (r) notify(r.busy ? "Already running" : "Checked just now"); }}><RefreshCw size={16} className={busy === "run" ? "spin" : ""} /> Run checks now</button>
    </header>
    <nav className="h-scroll arw-tabs" aria-label="Rewards sections">{TABS.map(([id, label]) => <button key={id} className={`chip sm ${(tab === "x" ? "" : tab) === id ? "on" : ""}`} aria-current={(tab === "x" ? "" : tab) === id ? "page" : undefined} onClick={() => navigate(`/admin/rewards${id ? `/${id}` : ""}`)}>{label}{id === "review" && waiting > 0 && <span className="chip-count warn">{waiting}</span>}</button>)}</nav>
    {error && <p className="rw-error" role="alert">{error}</p>}
    {desk.error && <ErrorState error={desk.error} onRetry={desk.reload} />}
    {!d ? !desk.error && <div aria-busy="true" aria-label="Loading"><Skeleton h={120} r={16} /><Skeleton h={260} r={16} mt={12} /></div>
      : tab === "campaigns" ? <Campaigns list={d.campaigns} send={send} busy={busy} error={error} />
        : tab === "review" ? <Review token={token} send={send} busy={busy} seen={seen} />
          : tab === "people" ? <People token={token} send={send} busy={busy} seen={seen} campaigns={d.campaigns} error={error} />
            : tab === "settings" ? <Settings s={d.settings} send={send} busy={busy} />
              : <Overview d={d} send={send} busy={busy} />}
  </>;
}

const Stat = ({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) => <div><dt>{label}</dt><dd>{value}{sub && <small>{sub}</small>}</dd></div>;
const signed = (usd6: string | undefined) => fmtUsd(BigInt(usd6 ?? 0) < 0n ? -centsOf((usd6 ?? "0").slice(1)) : centsOf(usd6));

const POOL: Record<AdminPool["level"], [string, string]> = {
  off: ["warn", "No pool set up yet. Points work, redeeming stays closed."], unknown: ["down", "Couldn't read the pool on Arc. Payments wait and nothing is lost."],
  ok: ["up", "The pool covers everything promised."], low: ["warn", "The pool is running low. Top it up soon."], urgent: ["down", "Top up the pool now. New redemptions may be refused."],
  mismatch: ["down", "The pool has paid more than our records show. Redeeming is closed. Run Reconcile."],
};
/** Our own X account, which the automatic checks run as (docs/20 § X checks). */
function XAccount({ d, send, busy }: { d: Desk; send: Send; busy: string | null }) {
  const { x } = d;
  const page = d.campaigns.find(c => c.kind === "x_follow" && c.status === "live")?.params.handle as string | undefined;
  const wrong = !!x.account && !!page && page.toLowerCase() !== x.account.toLowerCase();
  const callback = `${location.origin}/admin/rewards/x`;
  const [tone, label, text] = x.missing.length ? ["warn", "X not set up", `You review every X claim for now. Set ${x.missing.join(", ")} on the server first.`]
    : !x.account ? ["warn", "X not connected", "You review every X claim for now."]
      : x.broken ? ["down", "X sign-in ended", `X no longer accepts our sign-in as @${x.account}. X claims wait for you until you connect again.`]
        : wrong ? ["warn", `Connected as @${x.account}`, `The follow task is for @${page}. Sign in to X as @${page} and connect again, or most follows will need your review.`]
          : x.lastError ? ["down", `Connected as @${x.account}`, `The last check failed: ${x.lastError.message} (${dt(x.lastError.at)}). We keep trying. If it stays, check credits in the X console.`]
            : ["up", `Connected as @${x.account}`, "Follows, likes, reposts and comments are checked by themselves."];
  const connect = async () => { const r = await send<{ url: string }>("POST", "x/connect", { redirectUri: callback }); if (r) location.assign(r.url); };
  return <section className="card admin-section">
    <div className="admin-status-row"><span className={`admin-badge ${tone}`}><i className={`svc-dot ${tone}`} aria-hidden="true" />{label}</span></div>
    <p className="admin-what">{text}</p>
    {(!x.account || x.broken || wrong) && <><p className="admin-muted arw-gap">In the X console, add this callback URL to the app. Then sign in to X as our page and press Connect X. We ask to read only, never to post.</p><code className="admin-address">{callback}</code></>}
    <div className="admin-actions"><button className="button secondary" disabled={!!busy || x.missing.length > 0} onClick={connect}>{busy?.startsWith("x/") ? <Spinner /> : null} {x.account ? "Connect again" : "Connect X"}</button></div>
  </section>;
}

function Overview({ d, send, busy }: { d: Desk; send: Send; busy: string | null }) {
  const { notify } = useApp();
  const p = d.pool, c = d.counts;
  const [tone, text] = POOL[p.level];
  return <div className="admin-page">
    <section className="card admin-section">
      <div className="admin-status-row"><span className={`admin-badge ${tone}`}><i className={`svc-dot ${tone}`} aria-hidden="true" />Rewards pool</span><span className="admin-tier">Redeeming is {d.settings.redeemOpen ? "open" : "closed"}</span></div>
      <p className="admin-what">{text}</p>
      <dl className="admin-metrics arw-gap">
        <Stat label="In the pool" value={p.balanceUsd6 ? fmtUsd6(p.balanceUsd6) : "—"} />
        <Stat label="Promised, not claimed yet" value={fmtUsd6(p.promisedUsd6)} />
        <Stat label="Free" value={p.freeUsd6 ? signed(p.freeUsd6) : "—"} sub={p.daysLeft != null ? `about ${p.daysLeft} days at this pace` : undefined} />
        <Stat label="If everyone redeemed all points" value={signed(p.owedPointsUsd6)} />
        <Stat label="Payout key gas" value={p.signerGasUsd6 ? fmtUsd6(p.signerGasUsd6) : "—"} sub={p.level === "off" ? undefined : p.signerOk ? "Key matches the pool" : "Key doesn't match the pool"} />
      </dl>
      {p.address && <><p className="admin-muted arw-gap">Top up by sending USDC on Arc from your own wallet to:</p><code className="admin-address">{p.address}</code></>}
      <div className="admin-actions"><button className="button secondary" disabled={!!busy || p.level === "off"} onClick={async () => { const r = await send<{ checked: number; fixed: number }>("POST", "reconcile"); if (r) notify(r.fixed ? `Added ${r.fixed} missing payments` : `All ${r.checked} payments match`); }}>{busy === "reconcile" ? <Spinner /> : null} Reconcile with chain</button></div>
    </section>
    <section className="card admin-section"><h2 className="admin-h2">Totals</h2>
      <dl className="admin-metrics">
        <Stat label="People" value={fmtPts(c.people)} /><Stat label="Points earned" value={fmtPts(c.earned)} sub={fmtUsd6(ptsToUsd6(c.earned))} /><Stat label="Points held now" value={fmtPts(c.balance)} /><Stat label="USDC claimed" value={fmtUsd6(c.claimed)} />
        <Stat label="Keeping money" value={fmtPts(c.holds)} sub={c.below ? `${c.below} below the minimum` : undefined} /><Stat label="Waiting for you" value={fmtPts(c.claims + c.redemptions)} sub={c.stuck ? `${c.stuck} payments retrying` : undefined} />
      </dl>
    </section>
    <XAccount d={d} send={send} busy={busy} />
    <section className="card admin-section"><h2 className="admin-h2">Alerts</h2>
      <dl className="admin-metrics">
        <Stat label="Low-pool alerts" value={d.alertsSet ? "On" : "Only on this page"} sub={d.alertsSet ? undefined : "Set ALERT_WEBHOOK_URL to get a message"} />
      </dl>
    </section>
    {d.log.length > 0 && <section className="card admin-section"><h2 className="admin-h2">Latest changes</h2><ul className="arw-log">{d.log.map((l, i) => <li key={i}><span>{l.action.replace(/_/g, " ")}</span><span>{dt(l.at)}</span></li>)}</ul></section>}
  </div>;
}

function Campaigns({ list, send, busy, error }: { list: AdminCampaign[]; send: Send; busy: string | null; error: string | null }) {
  const [edit, setEdit] = useState<AdminCampaign | "new" | null>(null);
  const { notify } = useApp();
  const put = (c: AdminCampaign, b: Partial<AdminCampaignInput>) => send("PUT", `campaigns/${c.id}`, b);
  return <div className="admin-page">
    <div className="admin-actions arw-top"><button className="button primary" onClick={() => setEdit("new")}><Plus size={16} /> New campaign</button><span className="admin-muted">Paused stays on the page. Hidden doesn&apos;t. Money already being kept still pays out.</span></div>
    {list.length === 0 && <section className="card admin-section"><p className="admin-muted">No campaigns yet.</p></section>}
    {list.map(c => { const b = busy === `campaigns/${c.id}`; return <section key={c.id} className="card admin-section arw-camp">
      <div className="arw-camp-main">
        <div className="admin-status-row"><strong>{c.title}</strong><span className={`admin-badge ${c.status === "live" ? "up" : c.status === "paused" ? "warn" : ""}`}>{c.status}</span>{c.hidden && <span className="admin-badge">hidden</span>}{c.inviteOnly && <span className="admin-badge">invite only</span>}</div>
        <p className="admin-muted">{KIND[c.kind]} · {pointsText(c)} · {c.maxUsers ? `${c.users} of ${c.maxUsers} people` : `${c.users} ${c.users === 1 ? "person" : "people"}, no limit`} · {fmtPts(c.done)} done · {fmtPts(c.pointsOut)}{c.maxPoints ? ` of ${fmtPts(c.maxPoints)}` : ""} points given or waiting{c.endsAt ? ` · ends ${dt(c.endsAt)}` : ""}</p>
      </div>
      <div className="admin-actions">
        {c.status === "live" ? <button className="button secondary" disabled={!!busy} onClick={() => put(c, { status: "paused" })}>{b ? <Spinner /> : <Pause size={15} />} Pause</button>
          : <button className="button primary" disabled={!!busy} onClick={() => put(c, { status: "live" })}>{b ? <Spinner /> : <Play size={15} />} {c.status === "paused" ? "Resume" : "Go live"}</button>}
        <button className="button secondary" disabled={!!busy} onClick={() => put(c, { hidden: !c.hidden })}>{c.hidden ? <><Eye size={15} /> Show</> : <><EyeOff size={15} /> Hide</>}</button>
        <button className="button quiet" onClick={() => setEdit(c)}><Pencil size={15} /> Edit</button>
      </div>
    </section>; })}
    <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "New campaign" : "Edit campaign"}>
      {edit && <CampaignForm key={edit === "new" ? "new" : edit.id} c={edit === "new" ? null : edit} busy={!!busy} error={error} save={async (kind, b) => { const ok = edit === "new" ? await send<{ eased?: number }>("POST", "campaigns", { kind, ...b }) : await send<{ eased?: number }>("PUT", `campaigns/${edit.id}`, b); if (ok) { setEdit(null); notify(ok.eased ? `Saved. ${ok.eased} running ${ok.eased === 1 ? "goal" : "goals"} made easier too` : "Saved"); } }} />}
    </Sheet>
  </div>;
}
const pointsText = (c: AdminCampaign) => (c.kind === "x_engage" ? Object.entries((c.params.actions ?? {}) as Record<string, number>).map(([k, v]) => `${k} ${fmtPts(v)}`).join(", ") : `${fmtPts(c.points)} points`);

/** <input type="datetime-local"> speaks local time without a zone. */
const toLocal = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const num = (s: string) => (/^\d{1,9}$/.test(s.trim()) ? Number(s) : null);

function CampaignForm({ c, save, busy, error }: { c: AdminCampaign | null; save: (kind: RewardKind, b: Partial<AdminCampaignInput>) => void; busy: boolean; error: string | null }) {
  const p = (c?.params ?? {}) as { handle?: string; postUrl?: string; minUsd6?: string; days?: number; actions?: Record<string, number> };
  const [kind, setKind] = useState<RewardKind>(c?.kind ?? "x_engage");
  const [f, setF] = useState({
    title: c?.title ?? "", body: c?.body ?? "", points: String(c?.points ?? 100), maxUsers: c?.maxUsers ? String(c.maxUsers) : "", maxPoints: c?.maxPoints ? String(c.maxPoints) : "", perUser: String(c?.perUser ?? 1), per: c?.per ?? "once",
    inviteOnly: c?.inviteOnly ?? false, tierBonus: c?.tierBonus ?? false, startsAt: toLocal(c?.startsAt ?? null), endsAt: toLocal(c?.endsAt ?? null), sort: String(c?.sort ?? 100),
    handle: p.handle ?? "ownbacktech", postUrl: p.postUrl ?? "", min: p.minUsd6 ? usd6ToDollarsInput(p.minUsd6) : "10", days: String(p.days ?? 14), like: String(p.actions?.like ?? 10), repost: String(p.actions?.repost ?? 20), reply: String(p.actions?.reply ?? 30),
  });
  const [bad, setBad] = useState<string | null>(null);
  const on = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const text = (k: "title" | "body" | "points" | "maxUsers" | "maxPoints" | "perUser" | "sort" | "handle" | "postUrl" | "min" | "days" | "like" | "repost" | "reply", label: string, hint?: string, digits = false) =>
    <label className="field">{label}{hint && <em>{hint}</em>}<input value={f[k]} onChange={on(k)} inputMode={digits ? "numeric" : undefined} /></label>;
  const money = kind === "hold" || kind === "buy_keep" || kind === "referral";
  const submit = (status?: AdminCampaignInput["status"]) => {
    const n = { points: kind === "x_engage" ? 0 : num(f.points), perUser: num(f.perUser), sort: num(f.sort), days: num(f.days), like: num(f.like), repost: num(f.repost), reply: num(f.reply) };
    const minUsd6 = dollarsToUsd6(f.min);
    if (!f.title.trim()) return setBad("Give it a title.");
    if (n.points === null || n.perUser === null || n.sort === null || f.maxUsers && num(f.maxUsers) === null || f.maxPoints && num(f.maxPoints) === null) return setBad("Points and limits must be whole numbers.");
    if (money && (!minUsd6 || !n.days)) return setBad("Set the amount in dollars and the number of days.");
    if (kind === "x_engage" && (n.like === null || n.repost === null || n.reply === null)) return setBad("Points for each action must be whole numbers. Use 0 to leave one out.");
    setBad(null);
    const actions = Object.fromEntries(Object.entries({ like: n.like, repost: n.repost, reply: n.reply }).filter(([, v]) => v));
    save(kind, {
      title: f.title, body: f.body, points: n.points, maxUsers: f.maxUsers ? num(f.maxUsers) : null, maxPoints: f.maxPoints ? num(f.maxPoints) : null, perUser: n.perUser, per: f.per, inviteOnly: f.inviteOnly, tierBonus: f.tierBonus, sort: n.sort,
      params: kind === "x_follow" ? { handle: f.handle.replace(/^@/, "") } : kind === "x_engage" ? { postUrl: f.postUrl.trim(), actions } : money ? { minUsd6, days: n.days } : {},
      ...(f.startsAt ? { startsAt: new Date(f.startsAt).toISOString() } : {}), endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : null, ...(status ? { status } : {}),
    });
  };
  return <form className="arw-form" onSubmit={e => { e.preventDefault(); submit(c ? undefined : "live"); }}>
    {c ? <p className="admin-muted">{KIND[kind]}</p> : <label className="field">What people do<select value={kind} onChange={e => setKind(e.target.value as RewardKind)}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
    {text("title", "Title")}{text("body", "Text", " what users read under the title")}
    {kind === "x_follow" && text("handle", "X page")}
    {kind === "x_engage" && <>{text("postUrl", "Link of the X post")}<div className="arw-3">{text("like", "Points: like", undefined, true)}{text("repost", "Points: repost", undefined, true)}{text("reply", "Points: comment", undefined, true)}</div></>}
    {kind !== "x_engage" && text("points", "Points", ` = ${/^\d{1,9}$/.test(f.points) ? fmtUsd6(ptsToUsd6(f.points)) : "—"}`, true)}
    {money && <div className="arw-2">{text("min", kind === "buy_keep" ? "Smallest buy, $" : "Keep at least, $")}{text("days", "For how many days", undefined, true)}</div>}
    {money && c && <p className="admin-muted">People already on it: a lower amount or fewer days reaches them at once and can&apos;t be taken back. A higher one only counts for people who start later. Points stay as they were when each person started.</p>}
    <div className="arw-2">{text("maxUsers", "Most people", " empty = no limit", true)}{text("maxPoints", "Most points in total", " empty = no limit", true)}</div>
    <div className="arw-2">{text("perUser", "Times per person", undefined, true)}<label className="field">Counted<select value={f.per} onChange={e => setF({ ...f, per: e.target.value as typeof f.per })}><option value="once">In total</option><option value="day">Per day</option><option value="week">Per week</option><option value="month">Per month</option></select></label></div>
    <div className="arw-2"><label className="field">Starts<input type="datetime-local" value={f.startsAt} onChange={on("startsAt")} /></label><label className="field">Ends<input type="datetime-local" value={f.endsAt} onChange={on("endsAt")} /></label></div>
    <label className="arw-check"><input type="checkbox" checked={f.tierBonus} onChange={e => setF({ ...f, tierBonus: e.target.checked })} /> Multiply by the person&apos;s tier</label>
    <label className="arw-check"><input type="checkbox" checked={f.inviteOnly} onChange={e => setF({ ...f, inviteOnly: e.target.checked })} /> Invite only (add people under People)</label>
    {text("sort", "Order on the page", " smaller comes first", true)}
    {(bad ?? error) && <p className="rw-error" role="alert">{bad ?? error}</p>}
    <button className="button primary full" disabled={busy}>{busy ? <Spinner /> : null} {c ? "Save changes" : "Create and go live"}</button>
    {!c && <button type="button" className="button quiet full" disabled={busy} onClick={() => submit("draft")}>Save as draft</button>}
    {c && c.status !== "ended" && <button type="button" className="button quiet full" disabled={busy} onClick={() => submit("ended")}>End this campaign</button>}
  </form>;
}

const CHECK: Record<string, string> = { signed_in: "Signed in again", own_wallet: "Own wallet", not_blocked: "Not blocked", account_age: "Account age", enough_points: "Enough points", user_daily: "Personal limit", total_daily: "Daily limit", pool_covers: "Pool covers it" };
function Review({ token, send, busy, seen }: { token: Token; send: Send; busy: string | null; seen: number }) {
  const { navigate } = useApp();
  const q = useApi("admin:rewards:review", async () => api.adminRewardsReview(await token()));
  const reload = q.reload;
  useEffect(() => { if (seen) reload(); }, [seen, reload]);
  if (!q.data) return q.error ? <ErrorState error={q.error} onRetry={reload} /> : <Skeleton h={220} r={16} />;
  const decide = (path: string) => <div className="admin-actions"><button className="button primary" disabled={!!busy} onClick={() => send("POST", path, { approve: true })}>{busy === path ? <Spinner /> : null} Approve</button><button className="button quiet" disabled={!!busy} onClick={() => send("POST", path, { approve: false })}>Refuse</button></div>;
  const who = (r: { userId: string | null; name: string | null; email: string | null }) => r.userId ? <button className="link" onClick={() => navigate(`/admin/rewards/people?id=${r.userId}`)}>{r.email ?? r.name}</button> : "Deleted account";
  return <div className="admin-page">
    <section className="card admin-section"><h2 className="admin-h2">Money <span className="admin-count">{q.data.redemptions.length}</span></h2>
      {q.data.redemptions.length === 0 ? <p className="admin-muted">No redemptions waiting.</p> : q.data.redemptions.map(r => <article key={r.id} className="arw-review">
        <p><b>{fmtUsd6(r.usd6)}</b> for {fmtPts(r.points)} points · {who(r)} · {dt(r.at)}</p>
        <p className="admin-muted">{r.doneCount} rewards earned{r.joinedAt ? ` · joined ${dt(r.joinedAt)}` : ""} · {r.checks.map(c => `${CHECK[c.key] ?? c.key} ${c.ok ? "✓" : "✗"}`).join(" · ")}</p>
        {r.state === "review" ? decide(`redemptions/${r.id}`) : <p className="admin-bad">Payment retrying by itself: {r.error}</p>}
      </article>)}
    </section>
    <section className="card admin-section"><h2 className="admin-h2">Claims <span className="admin-count">{q.data.claims.length}</span></h2>
      {q.data.claims.length === 0 ? <p className="admin-muted">No claims waiting.</p> : q.data.claims.map(r => { const link = r.evidence.url ?? r.postUrl ?? (r.handle ? `https://x.com/${r.handle}` : null); return <article key={r.id} className="arw-review">
        <p><b>{r.title}</b>{r.action !== "done" ? ` · ${r.action}` : ""} · +{fmtPts(r.points)} · {who(r)} · {dt(r.at)}</p>
        <p className="admin-muted">{r.reason ? rewardReason[r.reason] ?? r.reason : "Needs a person"}{r.xUsername && <> · <a href={`https://x.com/${r.xUsername}`} target="_blank" rel="noreferrer noopener">@{r.xUsername}</a></>}{link && <> · <a href={link} target="_blank" rel="noreferrer noopener">Open link <ExternalLink size={12} /></a></>}</p>
        {decide(`claims/${r.id}`)}
      </article>; })}
    </section>
  </div>;
}

function People({ token, send, busy, seen, campaigns, error }: { token: Token; send: Send; busy: string | null; seen: number; campaigns: AdminCampaign[]; error: string | null }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(() => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get("id")));
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const list = useApi(`admin:rewards:people:${q}`, async () => api.adminRewardsPeople(await token(), q));
  const reload = list.reload;
  useEffect(() => { if (seen) reload(); }, [seen, reload]);
  return <div className="admin-page">
    <label className="field">Find a person<input type="search" value={text} onChange={e => setText(e.target.value)} placeholder="Name, email or X name" /></label>
    {!list.data ? list.error ? <ErrorState error={list.error} onRetry={reload} /> : <Skeleton h={260} r={16} /> : <section className="card admin-section">
      {list.data.people.length === 0 ? <p className="admin-muted">Nobody found.</p> : <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr>{["Person", "X", "Earned", "Can redeem", "To claim", "Claimed", "Portfolio", "Joined"].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{list.data.people.map(p => <tr key={p.id}><td><button className="link" onClick={() => setOpen(p.id)}>{p.email ?? p.name}</button>{p.blocked && <span className="admin-badge down">blocked</span>}</td><td>{p.xUsername ? `@${p.xUsername}` : "—"}</td><td>{fmtPts(p.earnedPoints)}</td><td>{fmtPts(p.balancePoints)}</td><td>{fmtUsd6(p.toClaimUsd6)}</td><td>{fmtUsd6(p.claimedUsd6)}</td><td>{p.valueUsd6 ? fmtUsd6(p.valueUsd6) : "—"}</td><td>{dt(p.joinedAt)}</td></tr>)}</tbody>
      </table></div>}
      <p className="admin-muted admin-access">The first 100, most points first. Search to find anyone else.</p>
    </section>}
    <Sheet open={!!open} onClose={() => setOpen(null)} title="Person">{open && <Person key={open} id={open} token={token} send={send} busy={busy} seen={seen} campaigns={campaigns} error={error} />}</Sheet>
  </div>;
}

function Person({ id, token, send, busy, seen, campaigns, error }: { id: string; token: Token; send: Send; busy: string | null; seen: number; campaigns: AdminCampaign[]; error: string | null }) {
  const [pages, setPages] = useState<(string | undefined)[]>([undefined]);
  const [adjust, setAdjust] = useState({ points: "", note: "" });
  const cursor = pages.at(-1);
  const one = useApi<AdminPersonDetail>(`admin:rewards:person:${id}:${cursor ?? ""}`, async () => api.adminRewardsPerson(await token(), id, cursor));
  const reload = one.reload;
  useEffect(() => { if (seen) reload(); }, [seen, reload]);
  const d = one.data;
  if (!d) return one.error ? <ErrorState error={one.error} onRetry={reload} /> : <Skeleton h={300} r={16} />;
  const n = /^-?\d{1,7}$/.test(adjust.points) ? Number(adjust.points) : 0;
  const t = d.totals, path = `people/${id}`;
  const secret = campaigns.filter(c => c.inviteOnly && !d.invitedTo.includes(c.id));
  return <div className="arw-person">
    <p><b>{d.who.email ?? d.who.name}</b>{d.who.xUsername ? ` · @${d.who.xUsername}` : ""} · joined {dt(d.who.joinedAt)} · {d.who.friends} invited</p>
    {d.who.wallet && <code className="admin-address">{d.who.wallet}</code>}
    <dl className="admin-metrics"><Stat label="Earned" value={fmtPts(t.earnedPoints)} /><Stat label="Can redeem" value={fmtPts(t.redeemablePoints)} /><Stat label="Being checked" value={fmtPts(t.pendingPoints)} /><Stat label="Redeemed" value={fmtPts(t.redeemedPoints)} /><Stat label="To claim" value={fmtUsd6(t.toClaimUsd6)} sub={t.reviewUsd6 !== "0" ? `${fmtUsd6(t.reviewUsd6)} in review` : undefined} /><Stat label="Claimed" value={fmtUsd6(t.claimedUsd6)} /><Stat label="Portfolio" value={d.who.valueUsd6 ? fmtUsd6(d.who.valueUsd6) : "—"} sub={d.who.readAt ? dt(d.who.readAt) : undefined} /></dl>
    {d.who.blocked && <p className="admin-note">Blocked: {d.who.blockedReason === "returned" ? "this login had an account before and deleted it" : d.who.blockedReason}</p>}
    <div className="admin-actions"><button className="button secondary" disabled={!!busy} onClick={() => send("POST", path, { blocked: !d.who.blocked })}>{d.who.blocked ? "Unblock" : "Block from rewards"}</button>
      {secret.map(c => <button key={c.id} className="button secondary" disabled={!!busy} onClick={() => send("POST", path, { inviteTo: c.id })}>Invite to {c.title}</button>)}</div>
    <form className="arw-adjust" onSubmit={async e => { e.preventDefault(); if (await send("POST", path, { adjustPoints: n, note: adjust.note })) setAdjust({ points: "", note: "" }); }}>
      <label className="field">Add or take points<input inputMode="text" placeholder="100 or -100" value={adjust.points} onChange={e => setAdjust({ ...adjust, points: e.target.value })} /></label><label className="field grow">Why<em> the person sees this</em><input value={adjust.note} onChange={e => setAdjust({ ...adjust, note: e.target.value })} /></label><button className="button primary" disabled={!!busy || !n || !adjust.note.trim()}>Save</button></form>
    {error && <p className="rw-error" role="alert">{error}</p>}
    <h3 className="admin-h2">Claims</h3>
    {d.claims.length === 0 ? <p className="admin-muted">None yet.</p> : <ul className="arw-log">{d.claims.map(c => <li key={c.id}><span>{c.title}{c.action !== "done" ? ` · ${c.action}` : ""} · {c.state}{c.reason ? ` (${rewardReason[c.reason] ?? c.reason})` : ""}{c.needSeconds && c.state === "pending" ? ` · ${c.holdState}, ${Math.floor(Number(c.okSeconds) / 86_400)} of ${Math.round(Number(c.needSeconds) / 86_400)} days` : ""}</span><span>{fmtPts(c.points)} · {dt(c.at)}</span></li>)}</ul>}
    <h3 className="admin-h2">Redemptions</h3>
    {d.redemptions.length === 0 ? <p className="admin-muted">None yet.</p> : <ul className="arw-log">{d.redemptions.map(r => <li key={r.id}><span>{fmtUsd6(r.usd6)} · {r.state}{r.error ? ` (${r.error})` : ""}{r.txUrl && <> · <a href={r.txUrl} target="_blank" rel="noreferrer noopener">Proof</a></>}</span><span>{fmtPts(r.points)} · {dt(r.at)}</span></li>)}</ul>}
    <h3 className="admin-h2">Full history</h3>
    {d.history.items.length === 0 ? <p className="admin-muted">Nothing yet.</p> : <ul className="arw-log">{d.history.items.map(h => <li key={h.id}><span>{h.kind}{h.title ? ` · ${h.title}` : ""}{h.note ? ` · ${h.note}` : ""}</span><span>{h.points ? h.points : fmtUsd6(h.usd6)} · {dt(h.at)}</span></li>)}</ul>}
    <div className="admin-actions">{pages.length > 1 && <button className="button quiet" onClick={() => setPages(pages.slice(0, -1))}>Newer</button>}{d.history.nextCursor && <button className="button quiet" onClick={() => setPages([...pages, d.history.nextCursor!])}>Older</button>}</div>
  </div>;
}

function Settings({ s, send, busy }: { s: AdminRewardSettings; send: Send; busy: string | null }) {
  const { notify } = useApp();
  const start = () => ({ min: String(s.minRedeemPoints), auto: usd6ToDollarsInput(s.autoApproveUsd6), user: usd6ToDollarsInput(s.userDailyUsd6), total: usd6ToDollarsInput(s.totalDailyUsd6), warn: usd6ToDollarsInput(s.poolWarnUsd6), age: String(s.minAccountAgeDays), checks: String(s.checksPerDay), grace: String(s.graceHours) });
  const [f, setF] = useState(start);
  const [tiers, setTiers] = useState(() => s.tiers.map(t => ({ name: t.name, min: usd6ToDollarsInput(t.minUsd6), days: String(t.days), mult: String(t.multBps / 10_000) })));
  const [bad, setBad] = useState<string | null>(null);
  const field = (k: keyof typeof f, label: string, hint: string) => <label className="field">{label}<input inputMode="decimal" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /><em>{hint}</em></label>;
  const usd = (t: string) => (/^0*(\.0*)?$/.test(t.trim()) && t.trim() ? "0" : dollarsToUsd6(t));
  const save = async () => {
    const m = { auto: usd(f.auto), user: usd(f.user), total: usd(f.total), warn: usd(f.warn) }, n = { min: num(f.min), age: num(f.age), checks: num(f.checks), grace: num(f.grace) };
    const next = tiers.map((t): RewardTier | null => { const minUsd6 = dollarsToUsd6(t.min), days = num(t.days), mult = /^\d(\.\d{1,2})?$/.test(t.mult) ? Math.round(Number(t.mult) * 10_000) : 0; return t.name.trim() && minUsd6 && days && mult >= 10_000 ? { name: t.name.trim(), minUsd6, days, multBps: mult } : null; });
    if (Object.values(m).some(v => v === null) || Object.values(n).some(v => v === null)) return setBad("Every field needs a number.");
    if (next.some(t => !t)) return setBad("Each tier needs a name, an amount, days, and a multiplier from 1 to 3.");
    setBad(null);
    if (await send("PUT", "settings", { minRedeemPoints: n.min, autoApproveUsd6: m.auto, userDailyUsd6: m.user, totalDailyUsd6: m.total, poolWarnUsd6: m.warn, minAccountAgeDays: n.age, checksPerDay: n.checks, graceHours: n.grace, tiers: next })) notify("Saved");
  };
  const flip = (b: Partial<AdminRewardSettings>) => send("PUT", "settings", b);
  return <div className="admin-page">
    <section className="card admin-section"><h2 className="admin-h2">Switches</h2>
      <div className="arw-switch"><div><strong>Redeeming</strong><p className="admin-muted">Off: people keep their points and can&apos;t redeem or claim.</p></div><button role="switch" aria-checked={s.redeemOpen} aria-label="Redeeming" className={`switch ${s.redeemOpen ? "on" : ""}`} disabled={!!busy} onClick={() => flip({ redeemOpen: !s.redeemOpen })}><span /></button></div>
      <div className="arw-switch"><div><strong>Leaderboard</strong><p className="admin-muted">Names are always hidden from users.</p></div><button role="switch" aria-checked={s.leaderboardOn} aria-label="Leaderboard" className={`switch ${s.leaderboardOn ? "on" : ""}`} disabled={!!busy} onClick={() => flip({ leaderboardOn: !s.leaderboardOn })}><span /></button></div>
    </section>
    <form onSubmit={e => { e.preventDefault(); void save(); }} className="admin-page">
      <section className="card admin-section"><h2 className="admin-h2">Redeeming</h2><div className="arw-grid">
        {field("min", "Smallest redemption, points", "1,000 points = $1")}{field("auto", "Approve by itself up to, $", "0 = you approve every one")}{field("user", "One person a day, $", "")}{field("total", "Everyone a day, $", "The contract has its own limit too")}{field("age", "Account age, days", "Before the first redemption")}{field("warn", "Warn when the pool has under, $", "")}
      </div></section>
      <section className="card admin-section"><h2 className="admin-h2">Keeping money</h2><div className="arw-grid">{field("checks", "Balance checks a day", "More is stricter and costs more")}{field("grace", "Hours to top up", "After that the days start over")}</div></section>
      <section className="card admin-section"><h2 className="admin-h2">Tiers</h2>
        {tiers.map((t, i) => <div key={i} className="arw-tier">{(["name", "min", "days", "mult"] as const).map(k => <label key={k} className="field">{{ name: "Name", min: "Average, $", days: "Days", mult: "Points ×" }[k]}<input value={t[k]} onChange={e => setTiers(tiers.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} /></label>)}<button type="button" className="button quiet sm" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>Remove</button></div>)}
        {tiers.length < 6 && <button type="button" className="button secondary sm" onClick={() => setTiers([...tiers, { name: "", min: "", days: "30", mult: "1.1" }])}><Plus size={14} /> Add a tier</button>}
      </section>
      {bad && <p className="rw-error" role="alert">{bad}</p>}
      <button className="button primary" disabled={!!busy}>{busy === "settings" ? <Spinner /> : null} Save settings</button>
    </form>
  </div>;
}

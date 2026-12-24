"use client";

import { useState, type ReactNode } from "react";
import { Copy, ExternalLink, RefreshCw } from "lucide-react";
import { useApp } from "./app-context";
import { Qr } from "./funds";
import { ErrorState, Skeleton } from "./states";
import { Spinner } from "./ui";
import { useApi } from "../lib/use-api";
import { api, type AdminPoolAction, type EvmAction, type HeldToken } from "../lib/api";
import { decimalToRaw, dollarsToUsd6, rawToDecimal, usd6ToDollarsInput } from "../lib/amounts";
import { ARC_USDC_ADDRESS, isArcSendCalls, isPoolCall } from "../lib/arc-guard";
import { fmtPts } from "../lib/rewards";
import type { Caution } from "../lib/reward-effects";
import { EVM_ADDR } from "../lib/wallet-send";

export type Sign = (body: AdminPoolAction, safe: (calls: EvmAction["calls"]) => boolean) => Promise<true | null>;

const usd = (v: string | null | undefined) => (v == null ? "—" : `$${/\.\d$/.test(rawToDecimal(BigInt(v), 6)) ? `${rawToDecimal(BigInt(v), 6)}0` : rawToDecimal(BigInt(v), 6)}`);
const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const Fact = ({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) => <div><dt>{label}</dt><dd>{value}{sub && <small>{sub}</small>}</dd></div>;
const Badge = ({ tone, children }: { tone: "up" | "warn" | "down"; children: ReactNode }) => <div className="admin-status-row"><span className={`admin-badge ${tone}`}><i className={`svc-dot ${tone}`} aria-hidden="true" />{children}</span></div>;

function Address({ value }: { value: string }) {
  const { notify } = useApp();
  return <><code className="admin-address">{value}</code><div className="admin-actions">
    <button type="button" className="button secondary" onClick={() => navigator.clipboard?.writeText(value).then(() => notify("Address copied"), () => {})}><Copy size={16} /> Copy</button>
    <a className="button quiet" href={`https://explorer.arc.io/address/${value}`} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} /> Arc explorer</a>
  </div></>;
}

/** Tokens other than USDC. `onTake` only where someone can move them. */
function Tokens({ list, onTake, note }: { list: HeldToken[] | null; onTake?: (t: HeldToken) => void; note: string }) {
  if (!list) return <p className="admin-muted arw-gap">Couldn&apos;t check for other tokens just now. Refresh to try again.</p>;
  if (!list.length) return <p className="admin-muted arw-gap">No other tokens here.</p>;
  return <><p className="admin-muted arw-gap">{note}</p><ul className="arw-log">{list.map(t => <li key={t.address}><span><strong>{t.qty} {t.symbol}</strong> · <a href={`https://explorer.arc.io/address/${t.address}`} target="_blank" rel="noreferrer noopener">{t.address.slice(0, 6)}…{t.address.slice(-4)}</a></span>{onTake && <button type="button" className="button quiet sm" onClick={() => onTake(t)}>Withdraw…</button>}</li>)}</ul></>;
}

/** /admin/rewards/pool (docs/20 § Pool page): the contract, the wallets around it, and every action, signed by the admin's own wallet. */
export function RewardsPool({ token, sign, ask, busy, seen }: { token: () => Promise<string>; sign: Sign; ask: (c: Caution, run: () => Promise<unknown>) => void; busy: string | null; seen: number }) {
  const desk = useApi(`admin:rewards:pool:${seen}`, async () => api.adminPool(await token()));
  const [f, setF] = useState({ fund: "", gas: "", take: "", to: "", per: "", day: "" });
  const [take, setTake] = useState<HeldToken | null>(null);
  const [bad, setError] = useState<{ at: string; text: string } | null>(null);
  const on = (k: keyof typeof f) => (e: { target: { value: string } }) => { setError(null); setF({ ...f, [k]: e.target.value }); };
  const d = desk.data;
  if (!d) return desk.error ? <ErrorState error={desk.error} onRetry={desk.reload} /> : <div aria-busy="true" aria-label="Loading"><Skeleton h={180} r={16} /><Skeleton h={220} r={16} mt={12} /></div>;
  const { pool: p, key, wallet: w } = d;
  const money = (s: string) => { const v = dollarsToUsd6(s); return v && v !== "0" ? v : null; };
  const input = (k: keyof typeof f, label: string, hint?: string, digits = true) => <label className="field">{label}{hint && <em>{hint}</em>}<input value={f[k]} onChange={on(k)} inputMode={digits ? "decimal" : undefined} autoComplete="off" spellCheck={false} /></label>;
  const spin = busy === "pool" ? <Spinner /> : null;

  const fail = (at: string, text: string) => setError({ at, text });
  const problem = (at: string) => bad?.at === at && <p className="rw-error" role="alert">{bad.text}</p>;

  const addMoney = (what: "fund" | "gas", to: string) => {
    const amountUsd6 = money(f[what]);
    if (!amountUsd6) return setError({ at: what, text: "Type an amount in dollars, like 5 or 2.50." });
    if (w?.maxUsd6 && BigInt(amountUsd6) > BigInt(w.maxUsd6)) return setError({ at: what, text: `Your wallet can send up to ${usd(w.maxUsd6)}, keeping a little for gas.` });
    ask({ title: what === "fund" ? `Add ${usd(amountUsd6)} to the pool?` : `Add ${usd(amountUsd6)} of gas money?`, label: "Continue to sign", rows: [
      { who: "Money", text: `${usd(amountUsd6)} USDC leaves your Ownback wallet on Arc now.` },
      what === "fund" ? { who: "Undo", text: p && same(p.owner, w?.address) ? "You can withdraw it from the pool later." : "Only the pool's owner wallet can take it out again.", warn: !same(p?.owner, w?.address) } : { who: "Undo", text: "You can't take it back from this page. Only the server's key can spend it, on Arc fees.", warn: true },
    ] }, async () => { const ok = await sign({ do: what, amountUsd6 }, c => c.length === 1 && isArcSendCalls(c, to, BigInt(amountUsd6))); if (ok) setF(x => ({ ...x, [what]: "" })); return ok; });
  };
  const withdraw = () => {
    if (!p || !w) return;
    const raw = decimalToRaw(f.take, take?.decimals ?? 6), to = f.to.trim() || w.address, held = BigInt(take?.raw ?? p.balanceUsd6), unit = take?.symbol ?? "USDC";
    if (!raw) return fail("take", "Type an amount.");
    if (raw > held) return fail("take", `The pool holds ${rawToDecimal(held, take?.decimals ?? 6)} ${unit}.`);
    if (!EVM_ADDR.test(to)) return fail("take", "That isn't an Arc address. It starts with 0x and has 42 characters.");
    const left = held - raw, owed = BigInt(p.promisedUsd6), short = !take && left < owed;
    ask({ title: `Withdraw ${f.take.trim()} ${unit}?`, label: "Continue to sign", danger: short, rows: [
      { who: "Goes to", text: `${to}${same(to, w.address) ? " (your Ownback wallet)" : ". Check it: a transfer to a wrong address can't be undone."}`, warn: !same(to, w.address) },
      ...(take ? [] : [{ who: "Left in the pool", text: usd(left.toString()) }]),
      ...(short ? [{ who: "People waiting for money", text: `${usd(p.promisedUsd6)} is already promised. After this the pool can't pay all of it until you add more.`, warn: true }] : []),
    ] }, async () => { const ok = await sign({ do: "withdraw", amountRaw: raw.toString(), to, ...(take ? { token: take.address } : {}) }, c => isPoolCall(c, p.address, "withdraw", [take?.address ?? ARC_USDC_ADDRESS, to, raw])); if (ok) { setF(x => ({ ...x, take: "", to: "" })); setTake(null); } return ok; });
  };
  const limits = () => {
    if (!p) return;
    const perPaymentUsd6 = money(f.per || usd6ToDollarsInput(p.maxPerPaymentUsd6)), perDayUsd6 = money(f.day || usd6ToDollarsInput(p.maxPerDayUsd6));
    if (!perPaymentUsd6 || !perDayUsd6) return fail("limits", "Both limits need an amount in dollars.");
    if (BigInt(perPaymentUsd6) > BigInt(perDayUsd6)) return fail("limits", "One payment can't be more than the daily limit.");
    ask({ title: "Change the contract's limits?", label: "Continue to sign", rows: [
      { who: "One payment", text: `${usd(p.maxPerPaymentUsd6)} → ${usd(perPaymentUsd6)}` }, { who: "One day", text: `${usd(p.maxPerDayUsd6)} → ${usd(perDayUsd6)}` },
      { who: "If the server key is ever stolen", text: `At most ${usd(perDayUsd6)} a day could be taken before you pause it.`, warn: BigInt(perDayUsd6) > BigInt(p.maxPerDayUsd6) },
    ] }, async () => { const ok = await sign({ do: "limits", perPaymentUsd6, perDayUsd6 }, c => isPoolCall(c, p.address, "setLimits", [BigInt(perPaymentUsd6), BigInt(perDayUsd6)])); if (ok) setF(x => ({ ...x, per: "", day: "" })); return ok; });
  };

  const gasCard = key && <section className="card admin-section">
    <h2 className="admin-h2">Payout key and gas</h2>
    <Badge tone={key.gasUsd6 === null ? "warn" : key.low ? "down" : (key.payoutsLeft ?? 0) < 25 ? "warn" : "up"}>{key.gasUsd6 === null ? "Couldn't read its balance" : key.low ? "No gas: payouts are stopped" : (key.payoutsLeft ?? 99) < 25 ? "Gas is running low" : "Has gas"}</Badge>
    <p className="admin-what">The server uses this wallet to send payouts. It pays Arc&apos;s network fee in USDC. The reward money itself never touches it.</p>
    <dl className="admin-metrics arw-gap"><Fact label="Gas money" value={usd(key.gasUsd6)} /><Fact label="Fee for one payout" value={key.perPayoutUsd6 ? `up to ${usd(key.perPayoutUsd6)}` : "—"} sub="At today's Arc gas price" /><Fact label="Enough for about" value={key.payoutsLeft === null ? "—" : `${fmtPts(key.payoutsLeft)} payouts`} /></dl>
    <Address value={key.address} />
    <Tokens list={key.tokens} note="Only the server's key can move these, so this page can't withdraw them:" />
    <div className="arw-grid arw-gap">{input("gas", "Add gas money, $", "$1 is plenty; $5 is the most it may hold")}</div>
    {problem("gas")}<div className="admin-actions"><button type="button" className="button secondary" disabled={!!busy || !w} onClick={() => addMoney("gas", key.address)}>{spin} Add gas money</button></div>
  </section>;
  const wallet = <section className="card admin-section">
    <h2 className="admin-h2">Your wallet</h2>
    {w ? <><p className="admin-what">{p ? w.isOwner ? "This wallet owns the pool, so you can withdraw, pause and change limits here." : "This wallet can add money. Only the owner wallet can withdraw, pause or change limits." : "Use this address as the pool's owner to manage everything from this page."}</p>
      <dl className="admin-metrics arw-gap"><Fact label="USDC on Arc" value={usd(w.usdcUsd6)} /></dl><Address value={w.address} />
      {p && !w.isOwner && <p className="admin-muted arw-gap">Owner: {p.owner}</p>}</> : <p className="admin-muted">Your Ownback wallet isn&apos;t ready. Open the app once, then come back.</p>}
  </section>;

  if (!p) return <div className="admin-page">
    <section className="card admin-section">
      <Badge tone="warn">Not set up yet</Badge>
      <p className="admin-what">The pool is a small contract on Arc that holds the reward money. Points work without it; redeeming stays closed.</p>
      <ol className="arw-steps">
        <li><strong>Make a payout key.</strong> {key ? "Done. Its address is below." : <>Run <code>cast wallet new</code> on your computer and save the private key on the server as <code>REWARDS_SIGNER_KEY</code>. Never paste it anywhere else.</>}</li>
        <li><strong>Put the contract on Arc.</strong> From <code>contracts/</code>, run <code>DeployRewardsPool.s.sol</code> with your wallet as <code>REWARDS_POOL_OWNER</code> and the payout key&apos;s address as <code>REWARDS_PAYER</code>. The owner can&apos;t be changed later.</li>
        <li><strong>Tell the server.</strong> Set <code>REWARDS_POOL_ADDRESS</code> to the contract&apos;s address, then restart it.</li>
        <li><strong>Come back here</strong> to add reward money and gas, then open Redeeming in Settings.</li>
      </ol>
      {d.missing.length > 0 && <p className="admin-note">Missing on the server: {d.missing.join(", ")}</p>}
    </section>
    {wallet}{gasCard}
  </div>;

  const mayOwn = !!w?.isOwner;
  return <div className="admin-page">
    <section className="card admin-section">
      <Badge tone={!p.keyOk || key?.low ? "down" : p.paused ? "warn" : "up"}>{!p.keyOk ? "The server's key can't pay" : p.paused ? "Payouts paused" : key?.low ? "Payouts stopped: the payout key needs gas" : "Ready to pay"}</Badge>
      <dl className="admin-metrics arw-gap">
        <Fact label="In the pool" value={usd(p.balanceUsd6)} /><Fact label="Promised to people" value={usd(p.promisedUsd6)} /><Fact label="Paid so far" value={usd(p.totalPaidUsd6)} />
        <Fact label="Left to pay today" value={usd(p.leftTodayUsd6)} sub={`of ${usd(p.maxPerDayUsd6)}, resets 00:00 UTC`} /><Fact label="Most in one payment" value={usd(p.maxPerPaymentUsd6)} />
      </dl>
      {!p.keyOk && <><p className="admin-note arw-gap">The contract pays only for {p.payer}. {key ? "This server has a different key." : "This server has no key: set REWARDS_SIGNER_KEY."}</p>{key && mayOwn && <div className="admin-actions"><button type="button" className="button secondary" disabled={!!busy} onClick={() => ask({ title: "Let this server's key pay?", label: "Continue to sign", rows: [{ who: "New key", text: key.address }, { who: "Old key", text: `${p.payer} stops working at once.` }] }, () => sign({ do: "useKey" }, c => isPoolCall(c, p.address, "setPayer", [key.address])))}>{spin} Use this server&apos;s key</button></div>}</>}
      <div className="admin-actions"><button type="button" className="button quiet" disabled={!!busy} onClick={() => void desk.reload()}><RefreshCw size={16} /> Refresh</button></div>
    </section>
    <section className="card admin-section">
      <div className="admin-fund"><div><h2 className="admin-h2">Add reward money</h2>
        <p className="admin-muted">Send USDC on <strong>Arc</strong> only. On any other network this address isn&apos;t the pool and the money would be lost.</p>
        <Address value={p.address} /></div><Qr value={p.address} /></div>
      <div className="arw-grid arw-gap">{input("fund", "Or send from your Ownback wallet, $", w ? `It has ${usd(w.usdcUsd6)}` : "Wallet not ready")}</div>
      {problem("fund")}<div className="admin-actions"><button type="button" className="button primary" disabled={!!busy || !w} onClick={() => addMoney("fund", p.address)}>{spin} Add to the pool</button></div>
    </section>
    <section className="card admin-section">
      <h2 className="admin-h2">Withdraw</h2>
      <p className="admin-muted">{mayOwn ? `${take ? `${take.qty} ${take.symbol}` : `${usd(p.balanceUsd6)} USDC`} can be taken out.` : "Only the owner wallet can withdraw."}</p>
      {mayOwn && <><div className="arw-grid arw-gap">{input("take", `Amount, ${take?.symbol ?? "USDC"}`, `Up to ${rawToDecimal(BigInt(take?.raw ?? p.balanceUsd6), take?.decimals ?? 6)}`)}{input("to", "To", "Empty = your Ownback wallet", false)}</div>
        {problem("take")}<div className="admin-actions"><button type="button" className="button secondary" disabled={!!busy} onClick={withdraw}>{spin} Withdraw</button><button type="button" className="button quiet" onClick={() => setF({ ...f, take: rawToDecimal(BigInt(take?.raw ?? p.balanceUsd6), take?.decimals ?? 6) })}>All of it</button>{take && <button type="button" className="button quiet" onClick={() => { setTake(null); setF({ ...f, take: "", to: "" }); }}>Back to USDC</button>}</div></>}
      <Tokens list={p.tokens} onTake={mayOwn ? t => { setTake(t); setError(null); setF({ ...f, take: t.qty, to: "" }); } : undefined} note="Other tokens someone sent here. Anyone can send junk tokens, and names can be faked, so don't follow links in them. If you withdraw one, use an address from a wallet that shows it: the Ownback app shows only USDC on Arc." />
    </section>
    {gasCard}
    {mayOwn && <section className="card admin-section">
      <h2 className="admin-h2">Safety</h2>
      <p className="admin-muted">{p.paused ? "Payouts are stopped at the contract. Claims wait and nothing is lost." : "Pausing stops every payout at once. Claims wait and nothing is lost."}</p>
      <div className="admin-actions">{p.paused
        ? <button type="button" className="button primary" disabled={!!busy} onClick={() => ask({ title: "Start payouts again?", label: "Continue to sign", rows: [{ who: "People", text: "Claims that were waiting are paid at the next check." }] }, () => sign({ do: "unpause" }, c => isPoolCall(c, p.address, "unpause")))}>{spin} Start payouts</button>
        : <button type="button" className="button secondary" disabled={!!busy} onClick={() => ask({ title: "Pause payouts?", label: "Continue to sign", rows: [{ who: "People", text: "Nobody can redeem or be paid until you start it again. They keep their points." }, { who: "Money", text: "Stays in the pool. You can still withdraw it." }] }, () => sign({ do: "pause" }, c => isPoolCall(c, p.address, "pause")))}>{spin} Pause payouts</button>}</div>
      <div className="arw-grid arw-gap">{input("per", "Most in one payment, $", `Now ${usd(p.maxPerPaymentUsd6)}`)}{input("day", "Most in one day, $", `Now ${usd(p.maxPerDayUsd6)}`)}</div>
      {problem("limits")}<div className="admin-actions"><button type="button" className="button secondary" disabled={!!busy || (!f.per && !f.day)} onClick={limits}>{spin} Change limits</button></div>
    </section>}
    {wallet}
  </div>;
}

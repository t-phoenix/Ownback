"use client";

import { useEffect, useRef, useState } from "react";
import { Bitcoin, Check, ChevronRight, ExternalLink, Landmark, Monitor, Moon, Plus, Smartphone, Sun, VibrateOff, Vibrate, type LucideIcon } from "lucide-react";
import { useApp } from "../app-context";
import { useSession } from "../session-context";
import { ColorIcon, type IconName } from "../color-icon";
import { Monogram, haptic } from "../ui";
import { ErrorState, SkeletonList } from "../states";
import { api, ApiError } from "../../lib/api";
import { GmailSettings } from "./gmail";
import { useApi } from "../../lib/use-api";
import { errorCopy } from "../../lib/copy";
import { applyTheme, readTheme, type Theme } from "../../lib/theme";

function Row({ title, value, icon, onClick, danger }: { title: string; value?: string; icon: IconName; onClick?: () => void; danger?: boolean }) {
  return <button className="row" onClick={onClick} disabled={!onClick}>
    <ColorIcon name={icon} />
    <span className={`row-main row-title ${danger ? "bad-text" : ""}`}>{title}</span>
    {value && <span className="row-value soft">{value}</span>}
    {onClick && <ChevronRight size={16} className="row-chev" />}
  </button>;
}

/** A row that leaves the app: opens a public page in a new tab, and says so. */
function LinkRow({ title, sub, icon, href }: { title: string; sub: string; icon: IconName; href: string }) {
  return <a className="row" href={href} target="_blank" rel="noreferrer" aria-label={`${title}, opens in a new tab`}>
    <ColorIcon name={icon} />
    <span className="row-main"><span className="row-title">{title}</span><span className="row-sub">{sub}</span></span>
    <ExternalLink size={16} className="row-chev" />
  </a>;
}

/** The value moves with your thumb; it saves when you let go. */
function SliderRow({ icon, title, hint, value, min, max, step = 1, show, onSave }: { icon: IconName; title: string; hint: string; value: number; min: number; max: number; step?: number; show: (v: number) => string; onSave: (v: number) => void }) {
  const [v, setV] = useState(value);
  const saved = useRef(value);
  useEffect(() => { setV(value); saved.current = value; }, [value]);
  const commit = () => { if (v !== saved.current) { saved.current = v; onSave(v); } };
  return <div className="set-slider">
    <div className="set-slider-head"><ColorIcon name={icon} /><span className="row-main"><span className="row-title">{title}</span><span className="row-sub wrap">{hint}</span></span><output className="set-bubble num">{show(v)}</output></div>
    <input className="range" type="range" min={min} max={max} step={step} value={v} aria-label={title} aria-valuetext={show(v)}
      onChange={e => { setV(Number(e.target.value)); haptic(3); }} onPointerUp={commit} onKeyUp={commit} onBlur={commit}
      style={{ "--p": `${((v - min) / (max - min)) * 100}%` } as React.CSSProperties} />
    <div className="range-ends"><span>{show(min)}</span><span>{show(max)}</span></div>
  </div>;
}

/** The knob is a coin that rolls across and shows what you picked. */
function Toggle({ on, onChange, label, On, Off }: { on: boolean; onChange: (v: boolean) => void; label: string; On: LucideIcon; Off: LucideIcon }) {
  const I = on ? On : Off;
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`roll ${on ? "on" : ""}`} onClick={() => { haptic(8); onChange(!on); }}><span className="roll-knob"><I size={14} strokeWidth={2.4} /></span></button>;
}

const token = (t: string) => `https://xstocks-metadata.backed.fi/logos/tokens/${t}.png`;
/** `off`: no verified token to buy yet, so money sent there would only wait in its jar. */
const FALLBACKS: { id: string; label: string; icon?: string; Icon?: LucideIcon; off?: boolean }[] = [
  { id: "idx:sp500", label: "S&P 500", icon: token("SPYx") },
  { id: "idx:nasdaq100", label: "Nasdaq 100", icon: token("QQQx") },
  { id: "mat:gold", label: "Gold", icon: token("GLDx") },
  { id: "crypto:btc", label: "Bitcoin", Icon: Bitcoin, off: true },
  { id: "crypto:eth", label: "Ethereum", off: true },
  { id: "idx:tbills", label: "T-bills", Icon: Landmark, off: true },
];
const THEMES: { id: Exclude<Theme, "system">; label: string }[] = [{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }, { id: "green", label: "Green" }];

export function Settings() {
  const { navigate, notify } = useApp();
  const { me, signOut, refresh } = useSession();
  const rules = useApi("rules", api.rules);
  const [fallback, setFallback] = useState("idx:sp500");
  const [theme, setTheme] = useState<Theme>("system");
  const [buzz, setBuzz] = useState<boolean | null>(null); // null = this device can't vibrate
  useEffect(() => {
    setTheme(readTheme());
    if ("vibrate" in navigator && matchMedia("(pointer: coarse)").matches) { try { setBuzz(localStorage.getItem("ob-vibrate") !== "off"); } catch { setBuzz(true); } }
  }, []);
  useEffect(() => { if (rules.data) setFallback(rules.data.fallbackAsset); }, [rules.data]);
  const pickTheme = (t: Theme) => { setTheme(t); haptic(5); applyTheme(t); };
  const pickBuzz = (on: boolean) => { setBuzz(on); try { if (on) localStorage.removeItem("ob-vibrate"); else localStorage.setItem("ob-vibrate", "off"); } catch { /* storage blocked */ } };
  const save = async (patch: Parameters<typeof api.putRules>[0]) => {
    try { await api.putRules(patch); rules.reload(); await refresh(); notify("Saved"); }
    catch (e) { rules.reload(); if (rules.data) setFallback(rules.data.fallbackAsset); notify(errorCopy(e instanceof ApiError ? e.code : undefined)); }
  };
  const download = async () => {
    try {
      const data = await api.exportData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = "ownback-export.json"; a.click(); URL.revokeObjectURL(url);
    } catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); }
  };
  const r = rules.data;
  return <div className="page">
    <header className="page-head"><div><p className="kicker">Your rules, your data</p><h1 className="h-page">Settings</h1></div></header>

    <section className="card profile">
      <ColorIcon name="profile" size={52} />
      <div className="row-main"><strong className="h-card">{me?.displayName ?? "You"}</strong><span className="row-sub">{me?.email ?? (me?.authKind === "seed" ? "Seed phrase" : "Google")}</span></div>
      <button className="button secondary sm" onClick={() => navigate("/funds")}><Plus size={15} /> Add funds</button>
    </section>

    <ErrorState error={rules.error} onRetry={rules.reload} />
    <div className="settings-grid">
      <div className="settings-col">
        <section className="block"><p className="micro">Investing</p>
          {!r ? <SkeletonList rows={4} /> : <div className="card">
            <SliderRow icon="rate" title="Purchase rate" hint="Set aside from each purchase" value={r.rateBps / 100} min={2} max={10} show={v => `${v}%`} onSave={v => save({ rateBps: Math.round(v * 100) })} />
            <SliderRow icon="jars" title="Jar capacity" hint="A jar at this amount is ready to buy. Never a limit." value={Number(BigInt(r.readyMinUsd6) / 1_000_000n) || 5} min={1} max={50} show={v => `$${v}`} onSave={v => save({ readyMinUsd6: (BigInt(v) * 1_000_000n).toString() })} />
            <SliderRow icon="fees" title="Max fees" hint="Buys that cost more than this wait" value={r.maxFeeBps / 100} min={0.5} max={10} step={0.5} show={v => `${v}%`} onSave={v => save({ maxFeeBps: Math.round(v * 100) })} />
          </div>}
        </section>
        <section className="block"><p className="micro">When a brand isn&apos;t listed, put it in</p>
          <div className="fb-grid" role="radiogroup" aria-label="Fallback">
            {FALLBACKS.map(f => { const on = fallback === f.id; return <button key={f.id} role="radio" aria-checked={on} disabled={f.off && !on} className={`fb-tile ${on ? "on" : ""}`} onClick={() => { if (on) return; setFallback(f.id); haptic(6); void save({ fallbackAsset: f.id }); }}>
              <Monogram name={f.label} icon={f.icon} tone={f.id === "mat:gold" || f.id === "crypto:btc" ? "gold" : "sky"} size={40}>{f.Icon ? <f.Icon size={20} /> : undefined}</Monogram>
              <span className="fb-name">{f.label}</span>
              {f.off && <span className="fb-soon">Soon</span>}
              {on && <span className="fb-check"><Check size={12} strokeWidth={3} /></span>}
            </button>; })}
          </div>
        </section>
      </div>
      <div className="settings-col">
        <section className="block"><p className="micro">Appearance</p>
          <div className="card">
            <div className="row"><ColorIcon name="theme" /><span className="row-main"><span className="row-title">Match my device</span><span className="row-sub">Follows light or dark mode</span></span>
              <Toggle on={theme === "system"} label="Match my device" On={Monitor} Off={theme === "light" ? Sun : Moon} onChange={v => pickTheme(v ? "system" : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")} /></div>
            <div className="theme-pick" role="radiogroup" aria-label="Theme">
              {THEMES.map(t => <button key={t.id} role="radio" aria-checked={theme === t.id} className={`theme-card ${theme === t.id ? "on" : ""}`} onClick={() => pickTheme(t.id)}>
                <span className={`theme-mini mini-${t.id}`} aria-hidden="true"><i /><i /><i /></span><span>{t.label}</span></button>)}
            </div>
            {buzz !== null && <div className="row"><ColorIcon name="vibrate" /><span className="row-main"><span className="row-title">Vibration</span><span className="row-sub">A tick when you tap</span></span><Toggle on={buzz} label="Vibration" On={Vibrate} Off={VibrateOff} onChange={pickBuzz} /></div>}
          </div>
        </section>
        <section className="block"><p className="micro">Money & access</p>
          <div className="card list">
            <Row title="Wallets and sign-in" value={me?.evmAddress ? `${me.evmAddress.slice(0, 6)}…${me.evmAddress.slice(-4)}` : undefined} icon="wallet" />
            <Row title="Add funds" icon="funds" onClick={() => navigate("/funds")} />
            <Row title="Send" icon="send" onClick={() => navigate("/send")} />
            <Row title="AI credit" icon="add" onClick={() => navigate("/credit")} />
            {me?.rewards && <Row title="Rewards" icon="rewards" onClick={() => navigate("/rewards")} />}
            <Row title="Download my data" icon="download" onClick={download} />
            <Row title="Delete wallet" icon="trash" danger onClick={() => navigate("/wallet/delete")} />
          </div>
        </section>
        <GmailSettings />
        <section className="block"><p className="micro">Privacy & help</p>
          <div className="card list">
            <LinkRow title="How Ownback works" sub="From receipt to shares, step by step" icon="how" href="/how-it-works" />
            <LinkRow title="Risks" sub="What can go wrong, plainly" icon="risks" href="/risks" />
            <LinkRow title="Privacy" sub="What we read, keep and delete" icon="privacy" href="/privacy" />
            <LinkRow title="Terms" sub="The rules for using Ownback" icon="terms" href="/terms" />
          </div>
        </section>
      </div>
    </div>
    <button className="button quiet full" style={{ marginTop: 28 }} onClick={async () => { await signOut(); navigate("/signin"); }}>Sign out</button>
    <p className="fineprint center">Ownback v0.1 · Built with proof, not promises.</p>
  </div>;
}

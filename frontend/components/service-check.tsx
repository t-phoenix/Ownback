"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Mail, RefreshCw, ShieldCheck } from "lucide-react";
import { Logo } from "./logo";
import { api, ApiError, type PublicStatus } from "../lib/api";

export const CONTACT_EMAIL = "contact@ownback.tech";

/** undefined = checking; "down" = the API itself didn't answer (it's required too). */
export function useServiceStatus() {
  const [status, setStatus] = useState<PublicStatus | "down" | undefined>(undefined);
  const check = useCallback(async () => {
    setStatus(undefined);
    try { setStatus(await api.status()); } catch (e) {
      // 404 = a backend older than the check (Vercel can deploy before Render): let people in rather than block everyone.
      setStatus(e instanceof ApiError && e.status === 404 ? { ok: true, checkedAt: new Date().toISOString(), services: [] } : "down");
    }
  }, []);
  useEffect(() => { check(); }, [check]);
  return { status, check };
}

export function ServiceSplash() {
  return <div className="splash service-splash" aria-busy="true">
    <div className="service-splash-inner">
      <Logo />
      <div className="service-progress" aria-hidden="true"><i /></div>
      <p className="service-splash-text" role="status">Checking Ownback is ready…</p>
    </div>
  </div>;
}

export function Maintenance({ status, onRetry }: { status: PublicStatus | "down"; onRetry: () => void }) {
  const required = status === "down"
    ? [{ id: "api", name: "Ownback API", ok: false }]
    : status.services.filter(s => s.tier === "required");
  return <div className="maintenance">
    <div className="maintenance-card">
      <Logo />
      <span className="maintenance-icon" aria-hidden="true"><AlertTriangle size={26} /></span>
      <h1 className="h-display maintenance-title">Ownback is under maintenance</h1>
      <p className="maintenance-safe"><ShieldCheck size={18} aria-hidden="true" /> Your funds are safe. They stay in your own wallets while we fix this.</p>
      <ul className="maintenance-list" aria-label="Service status">
        {required.map(s => <li key={s.id}><i className={`svc-dot ${s.ok ? "up" : "down"}`} aria-hidden="true" />{s.name}<span>{s.ok ? "Up" : "Down"}</span></li>)}
      </ul>
      <button className="button primary full lg" onClick={onRetry}><RefreshCw size={18} /> Check again</button>
      <p className="fineprint center">Questions? Write to the developers at <a href={`mailto:${CONTACT_EMAIL}`}><Mail size={13} aria-hidden="true" /> {CONTACT_EMAIL}</a>.</p>
    </div>
  </div>;
}

/** Partial services never block sign-in: one line each. */
export function ServiceWarnings({ status }: { status: PublicStatus }) {
  const warns = status.services.filter(s => !s.ok && s.affects);
  if (!warns.length) return null;
  return <ul className="service-warnings" role="status">
    {warns.map(s => <li key={s.id}><AlertTriangle size={15} aria-hidden="true" /><span>{s.affects}</span></li>)}
  </ul>;
}

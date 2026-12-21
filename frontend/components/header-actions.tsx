"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { ColorIcon } from "./color-icon";
import { useApp } from "./app-context";
import { useApi } from "../lib/use-api";
import { api } from "../lib/api";
import { marketsOn } from "../lib/flags";
import { useSession } from "./session-context";

/**
 * D34 · Phone header icons. The phone tab bar holds only Home · Holdings · Add · Receipts · Jars,
 * so Markets, Activity, Jars (on Holdings) and Settings live here. Hidden from 900 px, where the sidebar has them.
 */
export type HeaderAction = "funds" | "jars" | "markets" | "activity" | "rewards" | "settings";

const SEEN = "ob:activity-seen";
export function markActivitySeen() { try { localStorage.setItem(SEEN, new Date().toISOString()); } catch { /* blocked */ } }

function useUnseenActivity(): number {
  const a = useApi("activity", api.activity);
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => { try { setSeen(localStorage.getItem(SEEN)); } catch { /* blocked */ } }, []);
  const items = a.data?.groups.flatMap(g => g.items) ?? [];
  return seen ? items.filter(i => i.at > seen).length : 0;
}

function ActivityBell() {
  const { navigate } = useApp();
  const unseen = useUnseenActivity();
  return <button className="icon-btn" aria-label={unseen ? `Activity, ${unseen} new` : "Activity"} onClick={() => navigate("/activity")}>
    <ColorIcon name="activity" size={27} />{unseen > 0 && <span className="dot" />}
  </button>;
}

export function HeaderActions({ items }: { items: HeaderAction[] }) {
  const { navigate } = useApp();
  const { me } = useSession();
  return <div className="header-actions only-mobile">
    {items.map(k => {
      if (k === "activity") return <ActivityBell key={k} />;
      if (k === "funds") return <button key={k} className="funds-pill" onClick={() => navigate("/funds")}><Plus size={16} strokeWidth={2.4} /> Add funds</button>;
      if (k === "markets" && !marketsOn || k === "rewards" && !me?.rewards) return null;
      const [label, to] = k === "jars" ? ["Jars", "/jars"] as const : k === "markets" ? ["Markets", "/markets"] as const : k === "rewards" ? ["Rewards", "/rewards"] as const : ["Settings", "/settings"] as const;
      return <button key={k} className="icon-btn" aria-label={label} onClick={() => navigate(to)}><ColorIcon name={k} size={27} /></button>;
    })}
  </div>;
}

"use client";

import { ChevronRight } from "lucide-react";
import { useApp } from "./app-context";
import { useSession } from "./session-context";
import { ColorIcon, type IconName } from "./color-icon";
import { Skeleton } from "./states";
import { Ring } from "./ui";
import { useApi } from "../lib/use-api";
import { api, type RewardKind } from "../lib/api";
import { fmtUsd6 } from "../lib/money";
import { fmtPts, holdDone, holdPct, homeRewards, ptsToUsd6 } from "../lib/rewards";

export const KIND_ICON: Record<RewardKind, IconName> = { x_connect: "x", x_follow: "x", x_engage: "x", receipt_add: "receipts", hold: "keep", buy_keep: "buy", referral: "invite", link_review: "link" };

const worth = (pts: string) => (BigInt(pts) > 0n ? `Worth ${fmtUsd6(ptsToUsd6(pts))}` : "Earn points, get USDC");

/** Home: points, the money being kept, and the next thing to earn. Every card opens Rewards. Home never shows a rewards error; the page does. */
export function RewardsHomeCards() {
  const { me } = useSession();
  return me?.rewards ? <Cards /> : null;
}

function Cards() {
  const { navigate } = useApp();
  const { data: d, error } = useApi("rewards", api.rewards);
  const open = () => navigate("/rewards");
  if (!d) return error ? null : <div className="rw-home" aria-busy="true" aria-label="Loading rewards"><Skeleton h={132} r={24} /><div className="rw-home-pair"><Skeleton h={136} r={24} /><Skeleton h={136} r={24} /></div></div>;

  const have = BigInt(d.totals.redeemablePoints), min = BigInt(d.minRedeemPoints);
  const claim = BigInt(d.totals.toClaimUsd6) > 0n;
  const { goal, next, more, invite } = homeRewards(d);
  return <section className="rw-home" aria-label="Rewards">
    <button className="card rw-home-main" onClick={open}>
      <span className="rw-home-top"><span className="micro">Rewards</span>
        {claim ? <span className="state-chip good">{fmtUsd6(d.totals.toClaimUsd6)} to claim</span> : have >= min && d.redeemOpen && !d.blocked ? <span className="state-chip good">Ready to redeem</span> : <ChevronRight size={18} />}</span>
      <span className="rw-home-num"><ColorIcon name="rewards" size={44} /><span><strong>{fmtPts(d.totals.balancePoints)} <small>points</small></strong><span className="sub">{worth(d.totals.balancePoints)}</span></span></span>
      {have < min && <span className="rw-home-min"><span className="rw-bar"><i style={{ width: `${Number((have * 100n) / min)}%` }} /></span><span>{fmtPts(min - have)} more to redeem {fmtUsd6(ptsToUsd6(min))}</span></span>}
    </button>
    {!d.blocked && (goal || next || invite) && <div className="rw-home-pair">
      {goal ? <button className={`card rw-home-tile ${goal.add ? "low" : ""}`} onClick={open}>
        <span className="rw-home-top"><Ring value={holdPct(goal.h)} size={44} stroke={4} label={`${holdPct(goal.h)}% done`}><b>{holdPct(goal.h)}%</b></Ring><span className="rw-pts">+{fmtPts(goal.c.points)}</span></span>
        <strong>{goal.c.title}</strong><span className="sub">{goal.add ? `Add ${fmtUsd6(goal.add)} to ${goal.h.state === "waiting" ? "start" : "stay on track"}` : holdDone(goal.h)}</span>
      </button> : invite && <button className="card rw-home-tile" onClick={open}>
        <span className="rw-home-top"><ColorIcon name="invite" size={40} /><span className="rw-pts">+{fmtPts(invite.points)}</span></span>
        <strong>{invite.title}</strong><span className="sub">{d.friends ? `${d.friends} joined with your link` : "Share your link"}</span>
      </button>}
      {next && <button className="card rw-home-tile" onClick={open}>
        <span className="rw-home-top"><ColorIcon name={KIND_ICON[next.kind]} size={40} /><span className="rw-pts">{next.steps ? "up to " : "+"}{fmtPts(next.points)}</span></span>
        <strong>{next.title}</strong><span className="sub">{more ? `${more} more to earn` : "Earn points"}</span>
      </button>}
    </div>}
  </section>;
}

/** Laptop sidebar: the balance in one line. */
export function RewardsSideCard() {
  const { navigate } = useApp();
  const { data: d } = useApi("rewards", api.rewards);
  return <button className="side-rewards" onClick={() => navigate("/rewards")}>
    <ColorIcon name="rewards" size={38} />
    <span><strong>{d ? `${fmtPts(d.totals.balancePoints)} points` : "Rewards"}</strong><span>{!d ? worth("0") : BigInt(d.totals.toClaimUsd6) > 0n ? `${fmtUsd6(d.totals.toClaimUsd6)} to claim` : worth(d.totals.balancePoints)}</span></span>
    <ChevronRight size={16} />
  </button>;
}

/** The maturity clock (docs/20 § Maturity). Pure, so every rule here is tested without a chain or a database. */
import type { RewardHoldState } from '../../shared/states.js';
import { keyed } from './config.js';

const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
export const RETRY_MS = 15 * MIN;    // couldn't read
export const CONFIRM_MS = 30 * MIN;  // first low reading: a blip, or money in flight between chains

export type Hold = { state: RewardHoldState; okSeconds: number; needSeconds: number; lastOkAt: Date | null; lowSince: Date | null };
export type Step = Hold & { nextCheckAt: Date | null; notify?: 'low' | 'reset' };

/**
 * One reading → the next state. `ok`: at or above the minimum, below it, or null when it couldn't be read.
 * `onFail`: a portfolio hold starts over after the grace time; a sold share can't come back, so a buy fails.
 */
export function stepHold(prev: Hold, ok: boolean | null, now: Date, o: { graceMs: number; onFail: 'restart' | 'fail'; nextSlot: Date }): Step {
  const { state, okSeconds: soFar, needSeconds, lastOkAt, lowSince: low } = prev; // a past step's `notify` must not repeat
  const h: Hold = { state, okSeconds: soFar, needSeconds, lastOkAt, lowSince: low };
  const t = now.getTime();
  if (h.state === 'matured' || h.state === 'failed') return { ...h, nextCheckAt: null };
  if (ok === null) return { ...h, nextCheckAt: new Date(t + RETRY_MS) };

  if (ok) {
    // Coming back from `waiting` or `below`: the clock starts (again) now. The low time isn't counted.
    const running = h.state === 'active' && h.lastOkAt;
    const okSeconds = h.okSeconds + (running ? Math.max(0, Math.floor((t - h.lastOkAt!.getTime()) / 1000)) : 0);
    if (okSeconds >= h.needSeconds) return { ...h, state: 'matured', okSeconds: h.needSeconds, lastOkAt: now, lowSince: null, nextCheckAt: null };
    const done = new Date(t + (h.needSeconds - okSeconds) * 1000 + MIN);
    return { ...h, state: 'active', okSeconds, lastOkAt: now, lowSince: null, nextCheckAt: done < o.nextSlot ? done : o.nextSlot };
  }

  if (h.state === 'waiting') return { ...h, nextCheckAt: new Date(Math.max(o.nextSlot.getTime(), t + 20 * HOUR)) };
  const lowSince = h.lowSince ?? now;
  const lowFor = t - lowSince.getTime();
  if (h.state === 'active') {
    if (lowFor < CONFIRM_MS) return { ...h, lowSince, nextCheckAt: new Date(lowSince.getTime() + CONFIRM_MS) };
    return { ...h, state: 'below', lowSince, nextCheckAt: soonest(o.nextSlot, new Date(lowSince.getTime() + o.graceMs)), notify: 'low' };
  }
  if (lowFor < o.graceMs) return { ...h, nextCheckAt: soonest(o.nextSlot, new Date(lowSince.getTime() + o.graceMs)) };
  if (o.onFail === 'fail') return { ...h, state: 'failed', nextCheckAt: null };
  return { ...h, state: 'waiting', okSeconds: 0, lastOkAt: null, lowSince: null, nextCheckAt: o.nextSlot, notify: 'reset' };
}
const soonest = (a: Date, b: Date) => (a < b ? a : b);

/** Everyone is read in the same batch, at a minute nobody can predict: one database wake-up, and no topping up just for the check. */
export function nextSlot(now: Date, checksPerDay: number): Date {
  const len = Math.floor(DAY / checksPerDay);
  const at = (i: number) => i * len + (Number.parseInt(keyed(`slot:${checksPerDay}:${i}`).slice(0, 8), 16) % Math.floor(len * 0.8));
  let i = Math.floor(now.getTime() / len);
  while (at(i) <= now.getTime()) i++;
  return new Date(at(i));
}

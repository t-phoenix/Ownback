/** Last time a real API request arrived. Background loops skip the DB when nobody is around so Neon can suspend (free tier). */
let lastActive = Date.now(); // boot counts as activity so leftover work is picked up once

export const IDLE_AFTER_MS = 10 * 60_000;

export function markActive(now = Date.now()): void {
  lastActive = now;
}

export function recentlyActive(now = Date.now()): boolean {
  return now - lastActive < IDLE_AFTER_MS;
}

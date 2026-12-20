import { Hono } from 'hono';
import { afterEach, describe, expect, it } from 'vitest';
import { summarize, withTimeout } from '../src/lib/services.js';
import { statusRoutes } from '../src/routes/status.js';
import { perDay, relayCost } from '../src/lib/admin-details.js';

describe('service check summary (docs/14)', () => {
  it('is ok when every required service is up, even with partial ones down', () => {
    expect(summarize([
      { id: 'db', name: 'Database', tier: 'required', ok: true },
      { id: 'og', name: '0G', tier: 'partial', ok: false },
    ])).toBe(true);
  });

  it('is not ok when a required service is down', () => {
    expect(summarize([
      { id: 'db', name: 'Database', tier: 'required', ok: false },
      { id: 'og', name: '0G', tier: 'partial', ok: true },
    ])).toBe(false);
  });

  it('times out slow probes', async () => {
    await expect(withTimeout(new Promise(() => {}), 10)).rejects.toThrow('timeout');
  });
});

describe('admin guard', () => {
  const app = new Hono().route('/', statusRoutes);
  const saved = process.env.ADMIN_USER_IDS;
  afterEach(() => { process.env.ADMIN_USER_IDS = saved; });

  it('404s without a token', async () => {
    process.env.ADMIN_USER_IDS = 'did:privy:admin';
    const r = await app.request('/admin/services');
    expect(r.status).toBe(404);
  });

  it('404s when no admins are configured, even with a token', async () => {
    process.env.ADMIN_USER_IDS = '';
    const r = await app.request('/admin/services', { headers: { 'x-privy-token': 'anything' } });
    expect(r.status).toBe(404);
  });

  it('hides detail pages (user list, gas ledger) from non-admins', async () => {
    process.env.ADMIN_USER_IDS = 'did:privy:admin';
    for (const id of ['privy', 'gas']) expect((await app.request(`/admin/services/${id}/details`)).status).toBe(404);
  });
});

describe('admin detail helpers', () => {
  it('buckets per UTC day, zero-filled, oldest first, dropping older times', () => {
    const now = Date.parse('2026-12-20T12:00:00Z');
    const pts = perDay([now, now - 3_600_000, now - 86_400_000, now - 40 * 86_400_000], 3, now);
    expect(pts).toEqual([{ t: '2026-12-18', v: 0 }, { t: '2026-12-19', v: 1 }, { t: '2026-12-20', v: 2 }]);
  });

  it('charges the relay its own balance drop, and nothing when it only received', () => {
    expect(relayCost(['R', 'U'], [1000, 50], [900, 50], 'R')).toEqual({ lamports: 100, payer: true });
    expect(relayCost(['U', 'R'], [50, 1000], [40, 1500], 'R')).toEqual({ lamports: 0, payer: false });
    expect(relayCost(['U'], [50], [40], 'R')).toEqual({ lamports: 0, payer: false });
  });
});

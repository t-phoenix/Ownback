import { Hono } from 'hono';
import { afterEach, describe, expect, it } from 'vitest';
import { summarize, withTimeout } from '../src/lib/services.js';
import { statusRoutes } from '../src/routes/status.js';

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
});

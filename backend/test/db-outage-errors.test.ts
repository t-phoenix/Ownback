import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { jsonError } from '../src/lib/http.js';
import { IDLE_AFTER_MS, markActive, recentlyActive } from '../src/lib/activity.js';

const app = new Hono();
app.get('/quota', () => {
  throw Object.assign(new Error('Your account or project has exceeded the compute time quota. Upgrade your plan to increase limits.'), { code: 'XX000' });
});
app.get('/bug', () => {
  throw new TypeError('x is undefined');
});
app.onError((err, c) => jsonError(c, err));

describe('DB outage errors (18 Dec Neon quota outage)', () => {
  it('maps a Neon quota refusal to retryable UPSTREAM 502, not INTERNAL 500', async () => {
    const r = await app.request('/quota');
    expect(r.status).toBe(502);
    expect((await r.json()).error).toMatchObject({ code: 'UPSTREAM', retryable: true });
  });

  it('keeps real bugs as INTERNAL 500 JSON', async () => {
    const r = await app.request('/bug');
    expect(r.status).toBe(500);
    expect((await r.json()).error.code).toBe('INTERNAL');
  });
});

describe('activity window', () => {
  it('goes idle after IDLE_AFTER_MS without requests', () => {
    markActive(1_000);
    expect(recentlyActive(1_000 + IDLE_AFTER_MS - 1)).toBe(true);
    expect(recentlyActive(1_000 + IDLE_AFTER_MS)).toBe(false);
  });
});

import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { bearerSession, jsonError, requireCsrf } from '../src/lib/http.js';
import { sessionId } from '../src/lib/ids.js';

const app = new Hono();
app.all('/t', (c) => {
  try {
    requireCsrf(c);
    return c.json({ sid: bearerSession(c) ?? null });
  } catch (e) {
    return jsonError(c, e);
  }
});

const sid = sessionId();

describe('bearer sessions (docs/17)', () => {
  it('reads a well-formed bearer session id', async () => {
    const r = await app.request('/t', { headers: { authorization: `Bearer ${sid}` } });
    expect(await r.json()).toEqual({ sid });
  });

  it('ignores malformed headers', async () => {
    for (const h of ['Bearer', `Basic ${sid}`, 'Bearer short', `Bearer ${sid} x`, `Bearer ${sid}'--`]) {
      const r = await app.request('/t', { headers: { authorization: h } });
      expect((await r.json()).sid ?? null).toBeNull();
    }
  });

  it('skips CSRF only for bearer POSTs', async () => {
    expect((await app.request('/t', { method: 'POST', headers: { authorization: `Bearer ${sid}` } })).status).toBe(200);
    expect((await app.request('/t', { method: 'POST' })).status).toBe(401);
    expect((await app.request('/t', { method: 'POST', headers: { cookie: 'ob_csrf=a', 'x-ob-csrf': 'b' } })).status).toBe(401);
    expect((await app.request('/t', { method: 'POST', headers: { cookie: 'ob_csrf=a', 'x-ob-csrf': 'a' } })).status).toBe(200);
  });
});

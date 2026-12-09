// POST /api/visit { campaign, source }: counts an arrival from a link the content engine sent (D39).
// GET /api/visit: totals per video and platform, read by the content engine's learning loop. Counts only, nothing about visitors.
import { body, send, sameOrigin } from '../lib/http.js';
import { ipKey } from '../lib/auth.js';
import { allow, visit, visits } from '../lib/store.js';

const SOURCES = ['youtube', 'x', 'instagram'];
export const validVisit = (b) => /^[a-z0-9-]{3,60}$/.test(String(b.campaign || '')) && SOURCES.includes(b.source);

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') return send(res, 200, { visits: await visits() }, { 'Cache-Control': 'public, max-age=300' });
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });
    if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden.' });
    const b = body(req);
    if (!validVisit(b)) return send(res, 400, { error: 'Bad visit.' });
    if (!(await allow('visit:' + ipKey(req), 10, 3600))) return send(res, 200, { ok: true }); // a reloader counts once in a while, quietly
    await visit({ campaign: b.campaign, source: b.source });
    return send(res, 200, { ok: true });
  } catch (e) {
    console.error('visit failed', e.message);
    return send(res, 500, { error: 'Try again later.' });
  }
}

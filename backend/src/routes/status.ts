import { Hono, type Context } from 'hono';
import { ApiError } from '../shared/errors.js';
import { jsonError } from '../lib/http.js';
import { resolvePrivyIdentity, type PrivyIdentity } from '../lib/privy.js';
import { adminCards, publicStatus } from '../lib/services.js';
import { adminDetails } from '../lib/admin-details.js';

export const statusRoutes = new Hono();

/** Service check before sign-in (docs/14). Public: up/down only, no balances or hosts. */
statusRoutes.get('/status', async (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json(await publicStatus());
});

/**
 * Admin auth from a Privy access token, not a DB session, so the desk works while the DB is down.
 * Returns the admin's Privy id (for the rewards log). Non-admins get NOT_FOUND so the desk's existence isn't revealed.
 */
export const requireAdmin = async (c: Context): Promise<string> => (await adminIdentity(c)).did;
/** The same check, with the admin's own wallets. */
export async function adminIdentity(c: Context): Promise<PrivyIdentity> {
  const allow = (process.env.ADMIN_USER_IDS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const token = c.req.header('x-privy-token');
  if (!allow.length || !token) throw new ApiError('NOT_FOUND');
  let id: PrivyIdentity;
  try {
    id = await resolvePrivyIdentity(token);
  } catch {
    throw new ApiError('NOT_FOUND');
  }
  if (!allow.includes(id.did.toLowerCase()) && !(id.email && allow.includes(id.email.toLowerCase()))) throw new ApiError('NOT_FOUND');
  return id;
}

statusRoutes.get('/admin/services', async (c) => {
  try {
    await requireAdmin(c);
    c.header('Cache-Control', 'no-store');
    return c.json({ services: await adminCards(c.req.query('fresh') === '1') });
  } catch (e) {
    return jsonError(c, e);
  }
});

/** One service's charts and tables, loaded when its page opens (docs/14). */
statusRoutes.get('/admin/services/:id/details', async (c) => {
  try {
    await requireAdmin(c);
    c.header('Cache-Control', 'no-store');
    return c.json(await adminDetails(c.req.param('id'), c.req.query('fresh') === '1'));
  } catch (e) {
    return jsonError(c, e);
  }
});

statusRoutes.post('/admin/render/deploy', async (c) => {
  try {
    await requireAdmin(c);
    const hook = process.env.RENDER_DEPLOY_HOOK;
    if (!hook) throw new ApiError('UPSTREAM', { reason: 'RENDER_DEPLOY_HOOK not set' });
    const r = await fetch(hook, { method: 'POST', signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new ApiError('UPSTREAM', { status: r.status });
    return c.json({ ok: true });
  } catch (e) {
    return jsonError(c, e);
  }
});

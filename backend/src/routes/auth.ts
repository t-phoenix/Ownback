import { Hono, type Context } from 'hono';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getSql } from '../db/client.js';
import { ApiError } from '../shared/errors.js';
import {
  clearSessionCookies,
  createSession,
  jsonError,
  mePayload,
  requireCsrf,
  requireUser,
  setSessionCookies,
  type AuthedUser,
} from '../lib/http.js';
import { newId, referralCode } from '../lib/ids.js';
import { resolvePrivyIdentity } from '../lib/privy.js';
import { verifySeedSignIn } from '../lib/seed-verify.js';
import { usdcAtaForSolAddress } from '../lib/solana-ata.js';

/** DB mirror of vault solanaRecipient: USDC ATA derived from solAddress (D28). */
function derivedUsdcAta(sol: string | null | undefined): string | null {
  if (!sol) return null;
  try {
    return usdcAtaForSolAddress(sol);
  } catch {
    return null;
  }
}

export const authRoutes = new Hono();

type AuthKind = AuthedUser['authKind'];

async function loadUserRow(userId: string): Promise<AuthedUser> {
  const sql = getSql();
  const urows = await sql<{
    id: string;
    auth_kind: AuthKind;
    email: string | null;
    display_name: string;
    evm_address: string | null;
    sol_address: string | null;
    referral_code: string;
  }[]>`SELECT id, auth_kind, email, display_name, evm_address, sol_address, referral_code FROM users WHERE id = ${userId}::uuid`;
  const row = urows[0]!;
  return {
    id: row.id,
    authKind: row.auth_kind === 'google' ? 'privy' : row.auth_kind,
    email: row.email,
    displayName: row.display_name,
    evmAddress: row.evm_address,
    solAddress: row.sol_address,
    referralCode: row.referral_code,
    sessionId: '',
  };
}

/** Web gets cookies; a native app (docs/17) gets the session ID once in the body and keeps it in the OS keychain. */
async function startSession(c: Context, userId: string, client?: 'native') {
  const sid = await createSession(userId, c.req.header('user-agent') ?? undefined);
  if (client !== 'native') setSessionCookies(c, sid);
  const u = await loadUserRow(userId);
  u.sessionId = sid;
  const rules = await getSql()`SELECT onboarded_at FROM rules WHERE user_id = ${userId}::uuid`;
  const user = mePayload(u, !!rules[0]?.onboarded_at);
  return c.json(client === 'native' ? { user, sessionToken: sid } : { user });
}

authRoutes.post('/auth/privy', async (c) => {
  try {
    const body = z
      .object({
        accessToken: z.string().min(1),
        // Allowed under MOCK_CHAIN so wireframes can pass addresses without Privy dashboard.
        evmAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional(),
        solAddress: z.string().min(32).optional(),
        email: z.string().email().optional(),
        client: z.literal('native').optional(),
        // Invite code from /r/<code>. Only counts for a new account.
        ref: z.string().regex(/^[A-Za-z0-9]{4,16}$/).optional().catch(undefined),
      })
      .parse(await c.req.json());

    const country = c.req.header('x-vercel-ip-country') || c.req.header('cf-ipcountry');
    if (country === 'US') throw new ApiError('GEO_BLOCKED');

    const identity = await resolvePrivyIdentity(body.accessToken, {
      evmAddress: body.evmAddress,
      solAddress: body.solAddress,
      email: body.email,
    });

    const sql = getSql();
    const existing = await sql<{ id: string }[]>`
      SELECT id FROM users
      WHERE privy_did = ${identity.did}
         OR circle_user_id = ${identity.did}
      LIMIT 1
    `;

    let userId: string;
    if (existing[0]) {
      userId = existing[0].id;
      const ata = derivedUsdcAta(identity.solAddress);
      await sql`
        UPDATE users SET
          auth_kind = 'privy',
          privy_did = ${identity.did},
          email = COALESCE(${identity.email}, email),
          display_name = COALESCE(${identity.displayName}, display_name),
          evm_address = COALESCE(${identity.evmAddress}, evm_address),
          sol_address = COALESCE(${identity.solAddress}, sol_address),
          sol_usdc_ata = COALESCE(${ata}, sol_usdc_ata)
        WHERE id = ${userId}::uuid
      `;
    } else {
      userId = newId();
      const name = identity.displayName || 'You';
      const ata = derivedUsdcAta(identity.solAddress);
      await sql`
        INSERT INTO users (
          id, auth_kind, privy_did, circle_user_id, email, display_name,
          evm_address, sol_address, sol_usdc_ata, referral_code, referred_by, country, created_at
        ) VALUES (
          ${userId}::uuid, 'privy', ${identity.did}, ${identity.did},
          ${identity.email}, ${name},
          ${identity.evmAddress}, ${identity.solAddress}, ${ata},
          ${referralCode(name)}, (SELECT id FROM users WHERE referral_code = ${body.ref?.toUpperCase() ?? null}), ${country ?? null}, now()
        )
      `;
      await sql`INSERT INTO rules (user_id, updated_at) VALUES (${userId}::uuid, now())`;
    }

    return await startSession(c, userId, body.client);
  } catch (e) {
    return jsonError(c, e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);
  }
});

authRoutes.get('/auth/seed/nonce', async (c) => {
  const sql = getSql();
  const nonce = randomBytes(16).toString('hex');
  const expires = new Date(Date.now() + 10 * 60 * 1000);
  await sql`INSERT INTO auth_nonces (nonce, expires_at) VALUES (${nonce}, ${expires})`;
  const message = `Ownback sign-in\nnonce:${nonce}`;
  return c.json({ nonce, message });
});

authRoutes.post('/auth/seed', async (c) => {
  try {
    const body = z
      .object({
        evmAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
        solAddress: z.string().min(32),
        evmSignature: z.string().min(1),
        solSignature: z.string().min(1),
        nonce: z.string().min(1),
        client: z.literal('native').optional(),
      })
      .parse(await c.req.json());

    const sql = getSql();
    const nonceRows = await sql<{ used_at: Date | null; expires_at: Date }[]>`
      SELECT used_at, expires_at FROM auth_nonces WHERE nonce = ${body.nonce} LIMIT 1
    `;
    const n = nonceRows[0];
    if (!n || n.expires_at.getTime() < Date.now()) throw new ApiError('AUTH_INVALID');
    if (n.used_at) throw new ApiError('NONCE_USED');

    // Both seed keys must sign the exact nonce message from GET /auth/seed/nonce.
    const ok = await verifySeedSignIn({
      evmAddress: body.evmAddress as `0x${string}`,
      solAddress: body.solAddress,
      message: `Ownback sign-in\nnonce:${body.nonce}`,
      evmSignature: body.evmSignature,
      solSignature: body.solSignature,
    });
    if (!ok) throw new ApiError('AUTH_INVALID');

    await sql`UPDATE auth_nonces SET used_at = now() WHERE nonce = ${body.nonce}`;

    const existing = await sql<{ id: string }[]>`
      SELECT id FROM users WHERE evm_address = ${body.evmAddress} OR sol_address = ${body.solAddress} LIMIT 1
    `;
    let userId: string;
    const ata = derivedUsdcAta(body.solAddress);
    if (existing[0]) {
      userId = existing[0].id;
      await sql`
        UPDATE users SET
          evm_address = ${body.evmAddress},
          sol_address = ${body.solAddress},
          sol_usdc_ata = ${ata}
        WHERE id = ${userId}::uuid
      `;
    } else {
      userId = newId();
      await sql`
        INSERT INTO users (id, auth_kind, display_name, evm_address, sol_address, sol_usdc_ata, referral_code, created_at)
        VALUES (
          ${userId}::uuid, 'seed', 'You', ${body.evmAddress}, ${body.solAddress}, ${ata},
          ${referralCode('You')}, now()
        )
      `;
      await sql`INSERT INTO rules (user_id, updated_at) VALUES (${userId}::uuid, now())`;
    }

    return await startSession(c, userId, body.client);
  } catch (e) {
    return jsonError(c, e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);
  }
});

authRoutes.post('/auth/logout', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    const body = z.object({ everywhere: z.boolean().optional() }).parse(await c.req.json().catch(() => ({})));
    const sql = getSql();
    if (body.everywhere) {
      await sql`DELETE FROM sessions WHERE user_id = ${user.id}::uuid`;
    } else {
      await sql`DELETE FROM sessions WHERE id = ${user.sessionId}`;
    }
    clearSessionCookies(c);
    return c.body(null, 204);
  } catch (e) {
    return jsonError(c, e);
  }
});

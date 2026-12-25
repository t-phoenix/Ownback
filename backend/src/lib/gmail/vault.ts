/** Gmail refresh tokens at rest (docs/22). Google requires the key to live in an HSM or KMS, so production uses Cloud KMS; local runs use TOKEN_ENC_KEY. */
import { createSign } from 'node:crypto';
import { seal, unseal } from '../rewards/x-auth.js';

type ServiceAccount = { client_email: string; private_key: string };
const account = (): ServiceAccount | null => {
  try {
    const a = JSON.parse(Buffer.from(process.env.GCP_SA_KEY ?? '', 'base64').toString('utf8')) as ServiceAccount;
    return a.client_email && a.private_key ? a : null;
  } catch { return null; }
};
/** projects/…/locations/…/keyRings/…/cryptoKeys/… */
const keyName = () => (/^projects\/[\w-]+\/locations\/[\w-]+\/keyRings\/[\w-]+\/cryptoKeys\/[\w-]+$/.test(process.env.GCP_KMS_KEY ?? '') ? process.env.GCP_KMS_KEY! : null);
const useKms = () => !!keyName() && !!account();

/** Settings the server still needs before anyone may connect Gmail, by name. */
export function vaultMissing(): string[] {
  const out = Buffer.from(process.env.TOKEN_ENC_KEY ?? '', 'base64').length === 32 ? [] : ['TOKEN_ENC_KEY'];
  if (process.env.NODE_ENV === 'production') { if (!keyName()) out.push('GCP_KMS_KEY'); if (!account()) out.push('GCP_SA_KEY'); }
  return out;
}

let token: { value: string; until: number } | null = null;
async function gcpToken(): Promise<string> {
  if (token && token.until > Date.now()) return token.value;
  const a = account()!, now = Math.floor(Date.now() / 1000), aud = 'https://oauth2.googleapis.com/token';
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/cloudkms', aud, iat: now, exp: now + 3600 })}`;
  const jwt = `${body}.${createSign('RSA-SHA256').update(body).sign(a.private_key).toString('base64url')}`;
  const r = await fetch(aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }), signal: AbortSignal.timeout(10_000) });
  const t = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!r.ok || !t.access_token) throw new Error(`kms_auth_${r.status}`);
  token = { value: t.access_token, until: Date.now() + ((t.expires_in ?? 3600) - 120) * 1000 };
  return token.value;
}
async function kms(op: 'encrypt' | 'decrypt', body: Record<string, string>): Promise<Record<string, string>> {
  const r = await fetch(`https://cloudkms.googleapis.com/v1/${keyName()}:${op}`, {
    method: 'POST', headers: { authorization: `Bearer ${await gcpToken()}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`kms_${op}_${r.status}`);
  return (await r.json()) as Record<string, string>;
}
// The user id is bound into the ciphertext: a token copied onto another account's row doesn't open.
const aad = (userId: string) => Buffer.from(`gmail:${userId}`).toString('base64');

export async function lockToken(userId: string, refresh: string): Promise<Buffer> {
  if (!useKms()) {
    if (vaultMissing().length) throw new Error('vault_not_configured');
    return Buffer.from(`l1:${seal(JSON.stringify([userId, refresh]))}`);
  }
  const r = await kms('encrypt', { plaintext: Buffer.from(refresh).toString('base64'), additionalAuthenticatedData: aad(userId) });
  return Buffer.from(`k1:${r.ciphertext}`);
}
/** null: this stored value can't be opened any more, so the user has to connect again. A KMS outage throws instead. */
export async function openToken(userId: string, stored: Uint8Array): Promise<string | null> {
  const s = Buffer.from(stored).toString();
  if (s.startsWith('k1:')) return Buffer.from((await kms('decrypt', { ciphertext: s.slice(3), additionalAuthenticatedData: aad(userId) })).plaintext!, 'base64').toString();
  const plain = s.startsWith('l1:') ? unseal(s.slice(3)) : null;
  const [owner, refresh] = plain ? (JSON.parse(plain) as [string, string]) : [];
  return owner === userId && refresh ? refresh : null;
}

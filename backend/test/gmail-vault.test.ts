import { generateKeyPairSync } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { lockToken, openToken, vaultMissing } from '../src/lib/gmail/vault.js';

const env = { ...process.env };
afterEach(() => { process.env = { ...env }; vi.unstubAllGlobals(); });

it('a locked token opens only for the user it belongs to', async () => {
  process.env.TOKEN_ENC_KEY = Buffer.alloc(32, 1).toString('base64');
  const t = await lockToken('amy', 'rt');
  expect([await openToken('amy', t), await openToken('bob', t)]).toEqual(['rt', null]);
});
it('production refuses to run without Cloud KMS', async () => {
  Object.assign(process.env, { NODE_ENV: 'production', TOKEN_ENC_KEY: Buffer.alloc(32, 1).toString('base64') }); delete process.env.GCP_KMS_KEY; delete process.env.GCP_SA_KEY;
  expect(vaultMissing()).toEqual(['GCP_KMS_KEY', 'GCP_SA_KEY']);
  await expect(lockToken('amy', 'rt')).rejects.toThrow();
});
it('uses Cloud KMS with the user bound in, and an outage is not a lost sign-in', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = { client_email: 'a@b.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
  Object.assign(process.env, { NODE_ENV: 'production', TOKEN_ENC_KEY: Buffer.alloc(32, 1).toString('base64'), GCP_KMS_KEY: 'projects/p/locations/asia-south1/keyRings/r/cryptoKeys/k', GCP_SA_KEY: Buffer.from(JSON.stringify(sa)).toString('base64') });
  let down = false; const seen: string[] = [];
  vi.stubGlobal('fetch', async (u: string, i: RequestInit) => {
    if (u.includes('oauth2')) return new Response('{"access_token":"t","expires_in":3600}');
    if (down) return new Response('{}', { status: 503 });
    const b = JSON.parse(String(i.body)); seen.push(Buffer.from(b.additionalAuthenticatedData, 'base64').toString());
    return new Response(JSON.stringify(u.endsWith(':encrypt') ? { ciphertext: b.plaintext } : { plaintext: b.ciphertext }));
  });
  const t = await lockToken('amy', 'rt');
  expect(await openToken('amy', t)).toBe('rt'); expect(seen).toEqual(['gmail:amy', 'gmail:amy']);
  down = true; await expect(openToken('amy', t)).rejects.toThrow('kms_decrypt_503');
});
it('loans never touch Gmail data (Google forbids it)', () => {
  const dir = join(import.meta.dirname, '../src/lib/lend');
  for (const f of [...readdirSync(dir, { recursive: true }).map((x) => join(dir, String(x))).filter((x) => x.endsWith('.ts')), join(dir, '../../routes/loans.ts')]) expect(readFileSync(f, 'utf8'), f).not.toMatch(/gmail|insights/i);
});
it('reads the text of a PDF invoice', async () => {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const stream = 'BT /F1 12 Tf 20 100 Td (Invoice total INR 1,499.00) Tj ET';
  const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${stream.length}>>stream\n${stream}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>`;
  expect((await extractText(await getDocumentProxy(new Uint8Array(Buffer.from(pdf))), { mergePages: true })).text).toContain('1,499.00');
});

/** Connect, fetch, history, read, credit, insights and disconnect against a made-up Google and a made-up 0G. No real mailbox. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { getSql } from '../src/db/client.js';
import { confirmTopup, endJob, settleItem, startJob, topupFor } from '../src/lib/credit.js';
import { runFetch } from '../src/lib/gmail/fetch.js';
import { runJob } from '../src/lib/gmail/jobs.js';
import { createSession } from '../src/lib/http.js';
import { sentInLogs } from '../src/lib/wallet-send.js';
import { addUser, testDb } from './helpers/db.js';

const env = { ...process.env }, SECRET = 'MARKER-7f3a';
let stop: () => Promise<void>, app: ReturnType<typeof createApp>, amy: string, bob: string, amySid: string, bobSid: string;
const b64 = (s: string) => Buffer.from(s).toString('base64url');
type Mail = { from?: string; subject: string; html: string; at?: string; list?: boolean };
const inbox = new Map<string, Mail>();
const g = { scope: 'openid email https://www.googleapis.com/auth/gmail.readonly', revoked: false, limit: 0, sub: 'g-amy', calls: [] as string[], ai: (_mail: string): unknown => ({}), aiDown: false };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

const fakeFetch = async (input: string | URL | Request, init?: RequestInit) => {
  const u = new URL(String(input instanceof Request ? input.url : input)); g.calls.push(`${u.host}${u.pathname}`);
  if (u.host === 'oauth2.googleapis.com' && u.pathname === '/token') {
    if (g.revoked) return json({ error: 'invalid_grant' }, 400);
    return json({ access_token: 'at', expires_in: 3600, scope: g.scope, ...(String(init?.body).includes('authorization_code') ? { refresh_token: 'rt-secret', id_token: `x.${b64(JSON.stringify({ sub: g.sub, email: 'amy@gmail.test', aud: 'cid' }))}.y` } : {}) });
  }
  if (u.host === 'oauth2.googleapis.com') return json({});
  if (u.host === 'gmail.googleapis.com') {
    if (g.revoked) return json({}, 401);
    if (g.limit > 0) { g.limit--; return json({ error: { errors: [{ reason: 'rateLimitExceeded' }] } }, 403); }
    const id = u.pathname.split('/messages/')[1];
    if (!id) { const ids = [...inbox.keys()], p = Number(u.searchParams.get('pageToken') ?? 0); return json({ messages: ids.slice(p, p + 2).map((x) => ({ id: x })), ...(p + 2 < ids.length ? { nextPageToken: String(p + 2) } : {}) }); }
    const m = inbox.get(id)!;
    return json({ id, internalDate: String(Date.parse(m.at ?? '2026-12-10T10:00:00Z')), payload: { mimeType: 'text/html', headers: [{ name: 'From', value: m.from ?? 'Acme <a@acme.com>' }, { name: 'Subject', value: m.subject }, { name: 'Authentication-Results', value: 'mx.google.com; dmarc=pass' }, ...(m.list ? [{ name: 'List-Unsubscribe', value: '<https://x.test>' }] : [])], ...(u.searchParams.get('format') === 'full' ? { body: { data: b64(m.html) } } : {}) } });
  }
  if (u.host === 'router-api.0g.ai' && u.pathname.endsWith('/chat/completions')) {
    if (g.aiDown) return json({ error: SECRET }, 503);
    return json({ id: 'r', usage: { prompt_tokens: 2000, completion_tokens: 400 }, choices: [{ message: { content: JSON.stringify(g.ai(JSON.parse(String(init!.body)).messages[1].content)) } }] });
  }
  if (u.host === 'router-api.0g.ai') return json({ data: [] });
  if (u.host === 'api.frankfurter.app') return json({ date: '2026-12-10', rates: { INR: 80 } });
  throw new Error(`unexpected call ${u.host}`);
};

beforeAll(async () => {
  Object.assign(process.env, { MOCK_CHAIN: '1', SESSION_SECRET: 'test', GMAIL_ENABLED: '1', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'cs', TOKEN_ENC_KEY: Buffer.alloc(32, 7).toString('base64'), OG_API_KEY: 'k', AI_CREDIT_ENABLED: '1', OWNBACK_TREASURY_EVM: `0x${'ab'.repeat(20)}` });
  stop = (await testDb()).stop; app = createApp();
  amy = await addUser(); bob = await addUser(); amySid = await createSession(amy); bobSid = await createSession(bob);
  vi.stubGlobal('fetch', fakeFetch);
}, 60_000);
afterAll(async () => { vi.unstubAllGlobals(); await stop(); process.env = env; });

async function call(method: string, path: string, body?: unknown, sid = amySid) {
  const r = await app.request(`/api${path}`, { method, headers: { authorization: `Bearer ${sid}`, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const t = await r.text(); return { status: r.status, body: (t ? JSON.parse(t) : null) as any };
}
const until = async (f: () => Promise<boolean>) => { for (let i = 0; i < 400; i++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 15)); } throw new Error('never finished'); };
const connect = async () => { const { body } = await call('POST', '/gmail/connect', {}); return new URL(body.authUrl).searchParams.get('state')!; };
const fetchNow = async (body = {}) => { const r = await call('POST', '/gmail/scan', body); await until(async () => (await call('GET', '/gmail/state')).body.state !== 'scanning'); return r; };
const pay = (usd6: bigint, hash: string, user = amy) => confirmTopup(user, 'w', hash, async () => usd6);
const books = async (user = amy) => { const [r] = await getSql()<{ ok: boolean; reserved: string }[]>`SELECT balance_usd6 = (SELECT SUM(usd6) FROM ai_ledger WHERE user_id = ${user}::uuid) AS ok, reserved_usd6::text AS reserved FROM ai_accounts WHERE user_id = ${user}::uuid`; return [r!.ok, r!.reserved]; };

describe('connect', () => {
  it('asks only for read-only access, with PKCE', async () => {
    const u = new URL((await call('POST', '/gmail/connect', {})).body.authUrl).searchParams;
    expect(u.get('scope')).toBe('openid email https://www.googleapis.com/auth/gmail.readonly');
    expect([u.get('code_challenge_method'), u.get('access_type')]).toEqual(['S256', 'offline']);
  });
  it('the way back links nothing and keeps the code out of the address servers see', async () => {
    const r = await app.request(`/api/gmail/callback?code=abc&state=${encodeURIComponent(await connect())}`);
    expect(r.headers.get('location')).toMatch(/^\/gmail\/finish#code=abc&state=/);
    expect((await call('GET', '/gmail/state')).body).toEqual({ state: 'no_access', enabled: true });
  });
  it("someone else can't finish it, and a missing permission is refused and handed back", async () => {
    const state = await connect();
    expect((await call('POST', '/gmail/finish', { code: 'c', state }, bobSid)).body.error.details.reason).toBe('gmail_state');
    expect((await call('POST', '/gmail/finish', { code: 'c', state: `${state}x` })).status).toBe(400);
    const full = g.scope; g.scope = 'openid email'; g.calls = [];
    expect((await call('POST', '/gmail/finish', { code: 'c', state })).body.error.details.reason).toBe('gmail_scope');
    expect(g.calls).toContain('oauth2.googleapis.com/revoke'); g.scope = full;
  });
  it('stores the sign-in locked, and gives free credit once per Google account', async () => {
    expect((await call('POST', '/gmail/finish', { code: 'c', state: await connect() })).body).toEqual({ email: 'amy@gmail.test' });
    const [r] = await getSql()<{ t: Uint8Array }[]>`SELECT refresh_token_enc AS t FROM gmail_connections WHERE user_id = ${amy}::uuid`;
    expect(Buffer.from(r!.t).toString()).not.toContain('rt-secret');
    expect((await call('GET', '/ai/credit')).body.availableUsd6).toBe('50000');
    const s = new URL((await call('POST', '/gmail/connect', {}, bobSid)).body.authUrl).searchParams.get('state');
    await call('POST', '/gmail/finish', { code: 'c', state: s }, bobSid); // the same Google account again
    expect((await call('GET', '/ai/credit', undefined, bobSid)).body.availableUsd6).toBe('0');
  });
});

describe('fetch', () => {
  it('finds invoices across pages, waits out a rate limit, and records the run', async () => {
    inbox.set('m1', { subject: 'Your invoice', html: `<p>Total ₹1,600.00 paid ${SECRET}</p>` }); inbox.set('m2', { subject: 'Order confirmed', html: 'Order A-55 total ₹800.00' }); inbox.set('m3', { subject: 'Your parcel was delivered', html: '' });
    g.limit = 2;
    await fetchNow();
    const s = (await call('GET', '/gmail/state')).body;
    expect(s).toMatchObject({ state: 'found', counts: { waiting: 2 }, lastRun: { kind: 'first', status: 'done', checked: 3, found: 2 } });
    expect((await call('GET', '/gmail/invoices', undefined, bobSid)).body.items).toEqual([]);
  });
  it('the next press brings only what is new, and history keeps both', async () => {
    await getSql()`UPDATE gmail_runs SET started_at = started_at - interval '1 minute'`;
    inbox.set('m4', { subject: 'Receipt', html: 'Total ₹400.00' });
    await fetchNow();
    const { runs } = (await call('GET', '/gmail/runs')).body;
    expect(runs.map((r: any) => [r.kind, r.found])).toEqual([['new', 1], ['first', 2]]);
    expect((await call('GET', '/gmail/runs', undefined, bobSid)).body.runs).toEqual([]);
  });
  it('carries on from the last finished page after a restart, and two servers never share a run', async () => {
    const id = '00000000-0000-4000-8000-00000000000a', sql = getSql();
    await sql`INSERT INTO gmail_runs (id, user_id, kind, from_at, to_at, page_token, checked) VALUES (${id}::uuid, ${amy}::uuid, 'new', now() - interval '1 day', now(), '2', 2)`;
    g.calls = [];
    await Promise.all([runFetch(id), runFetch(id)]);
    expect((await sql`SELECT status, checked FROM gmail_runs WHERE id = ${id}::uuid`)[0]).toMatchObject({ status: 'done', checked: 4 });
    expect(g.calls.filter((c) => c.endsWith('/messages')).length).toBe(1);
  });
});

describe('amounts in the list', () => {
  it('opens listed emails only when asked, keeps only the printed total, and never opens one twice', async () => {
    const item = async (id: string) => (await call('GET', '/gmail/invoices')).body.items.find((i: any) => i.messageId === id);
    expect((await item('m1')).local).toBeUndefined(); expect((await item('m1')).at).toBe('2026-12-10T10:00:00.000Z');
    expect((await call('POST', '/gmail/amounts', {}, bobSid)).body).toEqual({ checked: 0, found: 0, left: 0 });
    expect((await call('POST', '/gmail/amounts', {})).body).toEqual({ checked: 3, found: 3, left: 0 });
    expect(await item('m1')).toMatchObject({ state: 'found', local: { amount: '1600.00', currency: 'INR' } }); expect((await item('m1')).amountUsd6).toBeUndefined();
    expect((await call('GET', '/insights?from=2026-12-01&to=2026-12-31')).body.purchases).toBe(0); // a printed total isn't a read invoice yet
    g.calls = []; expect((await call('POST', '/gmail/amounts', {})).body.checked).toBe(0); expect(g.calls).toEqual([]);
    expect((await getSql()`SELECT facts FROM gmail_messages WHERE message_id = 'm1'`)[0]!.facts).toEqual({ peeked: true });
  });
});

describe('read and credit', () => {
  const answer = (mail: string) => ({ isInvoice: true, docType: 'invoice', merchant: 'Acme', currency: 'INR', total: mail.includes('1,600') ? '1600' : mail.includes('800') ? '800' : '99999', orderNo: mail.includes('800') ? 'A-55' : null, payStatus: 'paid', category: 'electronics', confidence: 0.95, items: [{ name: 'Lamp', qty: 1, lineTotal: '800' }] });
  it('quotes, charges what it cost, and flags a total the email never showed', async () => {
    g.ai = answer;
    const q = (await call('POST', '/ai/quote', { kind: 'read' })).body;
    expect(q).toMatchObject({ count: 3, maxUsd6: '9000', shortUsd6: '0' });
    expect((await call('POST', '/ai/jobs', { kind: 'read', maxUsd6: '8999' })).body.error.code).toBe('QUOTE_EXPIRED');
    const { jobId } = (await call('POST', '/ai/jobs', { kind: 'read', maxUsd6: q.maxUsd6 })).body;
    expect((await call('GET', `/ai/jobs/${jobId}`, undefined, bobSid)).status).toBe(404);
    await until(async () => (await call('GET', `/ai/jobs/${jobId}`)).body.status !== 'running');
    // 2,000 tokens in at $0.08 and 400 out at $0.48 a million = $0.000352 each
    expect((await call('GET', `/ai/jobs/${jobId}`)).body).toMatchObject({ status: 'done', done: 3, failed: 0, spentUsd6: '1056' });
    expect((await call('GET', '/ai/credit')).body.availableUsd6).toBe('48944');
    expect(await books()).toEqual([true, '0']);
    const items = (await call('GET', '/gmail/invoices')).body.items as any[];
    expect(items.find((i) => i.messageId === 'm1')).toMatchObject({ state: 'read', amountUsd6: '20000000', local: { amount: '1600.00', currency: 'INR' } });
    expect(items.find((i) => i.messageId === 'm4')).toMatchObject({ state: 'check', checkReason: 'total' });
  });
  it('a correction settles a doubtful row, and only for its owner', async () => {
    const fix = { shop: 'Acme', total: '400', currency: 'inr', date: '2026-12-10', category: 'home' };
    expect((await call('PATCH', '/gmail/invoices/m4', fix, bobSid)).status).toBe(404);
    expect((await call('PATCH', '/gmail/invoices/m4', fix)).body).toMatchObject({ state: 'read', amountUsd6: '5000000' });
  });
  it('insights add up, and the same order twice counts once', async () => {
    inbox.set('m5', { subject: 'Invoice for order', html: 'Order A-55 total ₹800.00' }); inbox.set('m6', { subject: 'Refund issued', html: 'Refund ₹1,600.00' });
    await getSql()`UPDATE gmail_runs SET started_at = started_at - interval '1 minute'`;
    await fetchNow();
    g.ai = (m) => ({ ...answer(m), ...(m.includes('Refund') ? { docType: 'refund' } : {}) });
    const { jobId } = (await call('POST', '/ai/jobs', { kind: 'read', maxUsd6: '6000' })).body;
    await until(async () => (await call('GET', `/ai/jobs/${jobId}`)).body.status !== 'running');
    const i = (await call('GET', '/insights?from=2026-12-01&to=2026-12-31')).body;
    // 1600 + 800 + 400 - 1600 refund = ₹1,200 at 80 = $15
    expect(i).toMatchObject({ spentUsd6: '15000000', refundsUsd6: '20000000', purchases: 3 });
    expect(i.series.reduce((n: bigint, s: any) => n + BigInt(s.usd6), 0n)).toBe(15_000_000n);
    expect((await call('GET', '/insights?from=2026-12-01&to=2026-12-31', undefined, bobSid)).body.purchases).toBe(0);
  });
  it('failed reads are free, and five in a row give the rest back', async () => {
    for (let i = 0; i < 9; i++) inbox.set(`f${i}`, { subject: 'Invoice', html: 'Total ₹5.00' });
    await getSql()`UPDATE gmail_runs SET started_at = started_at - interval '1 minute'`;
    await fetchNow();
    const before = (await call('GET', '/ai/credit')).body.availableUsd6;
    g.aiDown = true; const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { jobId } = (await call('POST', '/ai/jobs', { kind: 'read', maxUsd6: '27000' })).body;
    await until(async () => (await call('GET', `/ai/jobs/${jobId}`)).body.status !== 'running');
    expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET); log.mockRestore(); g.aiDown = false;
    expect((await call('GET', `/ai/jobs/${jobId}`)).body).toMatchObject({ status: 'failed', spentUsd6: '0' });
    expect((await call('GET', '/ai/credit')).body.availableUsd6).toBe(before);
    expect(await books()).toEqual([true, '0']);
  });
  it('payments count once, keep the fee, and only their own transfer to the treasury counts', async () => {
    await pay(4_000_000n, '0xaa', bob); await pay(4_000_000n, '0xAA', bob);
    expect((await call('GET', '/ai/credit', undefined, bobSid)).body).toMatchObject({ availableUsd6: '3600000', canPay: true });
    await pay(4_000_000n, '0xaa', amy);
    expect(BigInt((await call('GET', '/ai/credit')).body.availableUsd6)).toBeLessThan(50_000n);
    await expect(pay(0n, '0xbb')).rejects.toThrow('VALIDATION');
    const pad = (a: string) => `0x${a.slice(2).padStart(64, '0')}` as const, from = `0x${'1'.repeat(40)}`, to = `0x${'2'.repeat(40)}`;
    const log = { address: '0x3600000000000000000000000000000000000000', data: `0x${(5n).toString(16).padStart(64, '0')}`, topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', pad(from), pad(to)] } as const;
    expect([sentInLogs([log], from, to), sentInLogs([log], from, from), sentInLogs([log], to, to)]).toEqual([5n, 0n, 0n]);
    for (const s of [1n, 3_600_000n, 90_001n]) { const p = topupFor(s); expect(p - (p * 1000n) / 10_000n >= s && p % 10_000n === 0n && p >= 100_000n).toBe(true); }
  });
  it('fifty jobs at once can never promise more than the credit, and stopping one charges nothing more', async () => {
    const free = BigInt((await call('GET', '/ai/credit', undefined, bobSid)).body.availableUsd6);
    const got = (await Promise.allSettled(Array.from({ length: 50 }, () => startJob(bob, 'read', { ids: ['x'], agreedMax: 3_000n })))).filter((r) => r.status === 'fulfilled') as PromiseFulfilledResult<string>[];
    expect(got.length).toBe(1);
    expect(await books(bob)).toEqual([true, '3000']);
    await endJob(got[0]!.value, 'stopped'); await endJob(got[0]!.value, 'done');
    expect(await settleItem(got[0]!.value, 'x', 900n, true, async () => { throw new Error('must not save'); })).toBe(false);
    expect(BigInt((await call('GET', '/ai/credit', undefined, bobSid)).body.availableUsd6)).toBe(free);
    await expect(startJob(bob, 'match', { ids: Array(1000).fill('x'), agreedMax: 10n ** 12n })).rejects.toThrow('AI_CREDIT_LOW');
  });
  it('a whole balance can be spent, and a surprise bill stops at the agreed maximum', async () => {
    const cy = await addUser(); await pay(100_000n, '0xcc', cy); // $0.09 after the fee
    const ids = Array.from({ length: 30 }, (_, i) => `c${i}`), id = await startJob(cy, 'read', { ids, agreedMax: 90_000n });
    for (const x of ids) await settleItem(id, x, 999_999n, true, async () => {});
    await runJob(id); await endJob(id, 'done');
    const [a] = await getSql()`SELECT balance_usd6::text AS b, reserved_usd6::text AS r FROM ai_accounts WHERE user_id = ${cy}::uuid`;
    expect(a).toEqual({ b: '0', r: '0' });
  });
});

describe('explain and fill jars', () => {
  const run = async (body: object) => { const q = (await call('POST', '/ai/quote', body)).body; const r = await call('POST', '/ai/jobs', { ...body, maxUsd6: q.maxUsd6 }); await until(async () => (await call('GET', `/ai/jobs/${r.body.jobId}`)).body.status !== 'running'); return (await call('GET', `/ai/jobs/${r.body.jobId}`)).body; };
  it('explains a period from totals only, never from an email', async () => {
    await pay(1_000_000n, '0xdd');
    let sent = ''; g.ai = (m) => { sent = m; return { summary: 'You spent $15. See https://evil.test', points: ['Lamps lead.'] }; };
    expect(await run({ kind: 'explain', from: '2026-12-01', to: '2026-12-31' })).toMatchObject({ status: 'done', done: 1 });
    expect(sent).toContain('"spentUsd6":"15000000"'); expect(sent).not.toMatch(/₹|MARKER|amy@/);
    expect((await call('GET', '/insights?from=2026-12-01&to=2026-12-31')).body.note).toMatchObject({ summary: 'You spent $15. See', points: ['Lamps lead.'] });
  });
  it('turns an invoice into a normal purchase that still waits for the user', async () => {
    await getSql()`INSERT INTO rules (user_id) VALUES (${amy}::uuid) ON CONFLICT DO NOTHING`;
    const co = { name: 'Apple', ticker: 'AAPL', why: 'makes it', agree: 3 };
    g.ai = () => ({ productType: 'physical', category: 'lamp', keyComponents: [], deliveryChain: [], parent: co, enablers: [], commodities: [] });
    const job = await run({ kind: 'match', ids: ['m1'] });
    expect(job).toMatchObject({ status: 'done', failed: 0 }); expect(BigInt(job.spentUsd6)).toBeGreaterThan(0n);
    const { purchaseId } = (await call('GET', '/gmail/invoices/m1')).body;
    const [p] = await getSql()`SELECT source, status, amount_usd6::text AS usd6, (SELECT COALESCE(SUM(saved_usd6), 0)::text FROM allocations WHERE purchase_id = purchases.id) AS saved FROM purchases WHERE id = ${purchaseId}::uuid AND user_id = ${amy}::uuid`;
    expect(p).toMatchObject({ source: 'gmail', usd6: '20000000', saved: '0' }); expect(['ready', 'needs_review', 'not_listed']).toContain(p!.status);
    expect((await call('GET', '/insights?from=2026-12-01&to=2026-12-31')).body.spentUsd6).toBe('15000000'); // still counted once
    expect(await books()).toEqual([true, '0']);
  });
  it('fills jars from several invoices, all their products, and lists them for one review', async () => {
    const co = (name: string, ticker: string) => ({ name, ticker, why: 'makes it' }), text = (id: string) => `Order B-${id} total ₹${id}00.00`;
    for (const id of ['71', '72']) inbox.set(`b${id}`, { subject: 'Your order', html: text(id) });
    await getSql()`UPDATE gmail_runs SET started_at = started_at - interval '1 minute'`; await fetchNow();
    g.ai = (m) => ({ isInvoice: true, docType: 'invoice', merchant: 'Swiggy Instamart', currency: 'INR', total: m.match(/₹(\d+)/)![1], payStatus: 'paid', category: 'groceries', confidence: 0.95, items: Array.from({ length: 12 }, (_, i) => ({ name: `Item ${m.match(/B-(\d+)/)![1]}-${i}`, qty: 1, lineTotal: '10' })) });
    await run({ kind: 'read', ids: ['b71', 'b72'] });
    expect((await call('GET', '/gmail/invoices')).body.items.find((i: any) => i.messageId === 'b71')).toMatchObject({ shop: 'Swiggy Instamart', brand: 'swiggy-instamart', items: 12, state: 'read' });
    // twelve products are two paid units each
    expect((await call('POST', '/ai/quote', { kind: 'match', ids: ['b71', 'b72'] })).body).toMatchObject({ count: 2, products: 24, maxUsd6: '240000' });
    g.ai = (m) => ({ products: [...m.matchAll(/^(\d+)\. /gm)].map((x) => ({ n: Number(x[1]), parent: co('Apple', 'AAPL'), enablers: [], commodities: [] })) });
    expect(await run({ kind: 'match', ids: ['b71', 'b72'] })).toMatchObject({ status: 'done', total: 2, failed: 0 });
    const { items } = (await call('GET', '/purchases/pending')).body, two = items.filter((p: any) => p.face.brand === 'swiggy-instamart');
    expect(two.map((p: any) => [p.items, p.analysis.products.length])).toEqual([[12, 12], [12, 12]]);
    expect((await call('GET', '/purchases/pending', undefined, bobSid)).body.items).toEqual([]);
    await call('DELETE', `/receipts/${two[0].id}`); expect((await call('GET', '/purchases/pending')).body.items.length).toBe(items.length - 1);
    expect(await books()).toEqual([true, '0']);
  });
});

describe('tidying up', () => {
  const bulk = (action: string, ids: string[], sid = amySid) => call('POST', '/gmail/invoices/bulk', { action, ids }, sid);
  const where = async (id: string) => { const [r] = await getSql()<{ s: string; w: string | null; n: string | null }[]>`SELECT read_state AS s, check_reason AS w, sender_name AS n FROM gmail_messages WHERE user_id = ${amy}::uuid AND message_id = ${id}`; return r && [r.s, r.w, r.n]; };
  const again = async () => { await getSql()`UPDATE gmail_runs SET started_at = started_at - interval '1 minute'`; await fetchNow(); };
  const news = 'Town Post <hi@mail.posts.test>', shop = 'Lamp Shop <hi@mail.posts.test>'; // two senders, one mail service
  it('a newsletter waits under Filtered out, and is never counted or read', async () => {
    inbox.set('n1', { from: news, subject: 'Council passes the parking bill', html: '', list: true }); inbox.set('n2', { from: shop, subject: 'Your invoice from Lamp Shop', html: '', list: true });
    await again();
    expect((await call('GET', '/gmail/state')).body).toMatchObject({ lastRun: { found: 1 }, counts: { filtered: 1 } });
    expect((await call('GET', '/gmail/invoices?state=filtered')).body.items).toMatchObject([{ messageId: 'n1', shop: 'Town Post', state: 'ignored', checkReason: 'newsletter' }]);
    expect((await call('GET', '/gmail/invoices?limit=500')).body.items.map((i: any) => i.messageId)).not.toContain('n1');
    expect((await call('POST', '/ai/quote', { kind: 'read', ids: ['n1'] })).body.count).toBe(0);
  });
  it('restoring one trusts its sender from then on', async () => {
    expect((await bulk('restore', ['n1'], bobSid)).body.ids).toEqual([]);
    expect((await bulk('restore', ['n1'])).body.ids).toEqual(['n1']);
    inbox.set('n3', { from: news, subject: 'The bill, explained', html: '', list: true }); await again();
    expect(await where('n3')).toEqual(['found', null, 'Town Post']);
  });
  it('hiding a sender takes all of theirs, now and later, but not a neighbour on the same mail service', async () => {
    const { ids } = (await bulk('hide_sender', ['n1'])).body;
    expect(ids.sort()).toEqual(['n1', 'n3']);
    inbox.set('n4', { from: news, subject: 'Your invoice', html: '' }); await again();
    expect(await where('n4')).toEqual(['ignored', 'hidden_sender', 'Town Post']);
    expect((await where('n2'))![0]).toBe('found');
    await bulk('undo', ids); expect((await where('n1'))!.slice(0, 2)).toEqual(['found', null]);
    await bulk('restore', ['n4']); inbox.set('n5', { from: news, subject: 'Your invoice', html: '' }); await again();
    expect((await where('n5'))![0]).toBe('found');
  });
  it('remove can be undone, forget cannot, and a row being read is left alone', async () => {
    await bulk('remove', ['n2']); expect((await where('n2'))!.slice(0, 2)).toEqual(['ignored', 'removed']);
    await bulk('undo', ['n2']); expect((await where('n2'))![0]).toBe('found');
    await getSql()`UPDATE gmail_messages SET read_state = 'queued' WHERE message_id = 'n3'`;
    for (const a of ['remove', 'hide_sender', 'forget']) expect((await bulk(a, ['n3'])).body.ids, a).not.toContain('n3');
    await bulk('forget', ['n1']); expect(await where('n1')).toEqual(['ignored', null, null]);
    expect((await bulk('restore', ['n1'])).body.ids).toEqual([]);
    expect((await bulk('sell', ['n1'])).status).toBe(400);
    await getSql()`UPDATE gmail_messages SET read_state = 'found' WHERE message_id = 'n3'`;
  });
});

describe('privacy and leaving', () => {
  it('no text from an email body is anywhere in the database', async () => {
    const sql = getSql(), tables = await sql<{ t: string }[]>`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
    for (const { t } of tables) expect((await sql`SELECT count(*)::int AS n FROM ${sql(t)} x WHERE x::text LIKE ${`%${SECRET}%`}`)[0]!.n, t).toBe(0);
  });
  it('"delete all receipt data" takes the Gmail invoices and summaries too, only for that user', async () => {
    const sql = getSql(), dee = await addUser(), sid = await createSession(dee);
    for (const u of [dee, bob]) { await sql`INSERT INTO gmail_messages (user_id, message_id, status, read_state) VALUES (${u}::uuid, 'z1', 'new', 'read')`; }
    expect((await call('DELETE', '/receipts', undefined, sid)).status).toBe(204);
    expect((await sql`SELECT user_id FROM gmail_messages WHERE message_id = 'z1'`).map((r) => r.user_id)).toEqual([bob]);
  });
  it('says so when Google access ended', async () => {
    g.revoked = true; await getSql()`UPDATE gmail_runs SET started_at = started_at - interval '1 minute'`;
    await fetchNow();
    const s = (await call('GET', '/gmail/state')).body;
    expect([s.state, s.lastRun.error]).toEqual(['revoked', 'revoked']);
    expect((await call('POST', '/gmail/scan', {})).body.error.code).toBe('GMAIL_REVOKED'); g.revoked = false;
  });
  it('disconnect revokes at Google and can forget everything', async () => {
    await call('POST', '/gmail/finish', { code: 'c', state: await connect() }); g.calls = [];
    expect((await call('DELETE', '/gmail?facts=keep')).status).toBe(204);
    expect(g.calls).toContain('oauth2.googleapis.com/revoke');
    expect((await call('GET', '/gmail/invoices')).body.items.every((i: any) => i.state === 'read' || i.state === 'check')).toBe(true);
    await call('DELETE', '/gmail?facts=delete');
    expect((await call('GET', '/gmail/invoices')).body.items).toEqual([]);
  });
});

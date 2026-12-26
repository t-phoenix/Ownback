/** What counts as a purchase: copies, shop names, orders against quantity, and every way a row can be changed or removed. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { getSql } from '../src/db/client.js';
import { createSession } from '../src/lib/http.js';
import { newId } from '../src/lib/ids.js';
import { BRANDS, brandOf, categoryOf, shopFace } from '../src/shared/brands.js';
import { addUser, testDb } from './helpers/db.js';

const env = { ...process.env };
let stop: () => Promise<void>, app: ReturnType<typeof createApp>, amy: string, sid: string, bobSid: string;
beforeAll(async () => { Object.assign(process.env, { MOCK_CHAIN: '1', SESSION_SECRET: 'test' }); stop = (await testDb()).stop; app = createApp(); bobSid = await createSession(await addUser()); }, 60_000);
afterAll(async () => { await stop(); process.env = env; });
beforeEach(async () => { amy = await addUser(); sid = await createSession(amy); });

async function call(method: string, path: string, body?: unknown, who = sid) {
  const r = await app.request(`/api${path}`, { method, headers: { authorization: `Bearer ${who}`, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const t = await r.text(); return { status: r.status, body: (t ? JSON.parse(t) : null) as any };
}
type Buy = { shop?: string | null; usd?: number; on?: string; items?: object[]; status?: string; source?: string; gmail?: string; category?: string; minutes?: number };
async function buy(o: Buy = {}) {
  const id = newId(), sql = getSql(), usd = o.usd ?? 100;
  await sql`INSERT INTO purchases (id, user_id, source, status, shop, items, purchased_on, amount_local, currency, amount_usd6, invest_usd6, gmail_message_id, details, analysis, created_at)
    VALUES (${id}::uuid, ${amy}::uuid, ${o.source ?? 'photo'}, ${o.status ?? 'ready'}, ${o.shop === undefined ? 'Nike' : o.shop}, ${sql.json((o.items ?? [{ name: 'Air Max 90', qty: 1 }]) as never)}, ${o.on ?? '2026-12-10'}, ${usd}, 'USD', ${usd * 1e6}, ${usd * 5e4},
      ${o.gmail ?? null}, ${sql.json({ tax: '5.00' })}, ${o.category ? sql.json({ category: o.category }) : null}, now() + make_interval(mins => ${o.minutes ?? 0}))`;
  return id;
}
type Mail = { shop?: string; usd?: number; on?: string; state?: string; dup?: string; order?: string; purchase?: string; items?: object[]; at?: string };
async function mail(id: string, o: Mail = {}) {
  const sql = getSql(), usd = o.usd ?? 20;
  await sql`INSERT INTO gmail_messages (user_id, message_id, status, read_state, shop, sender_domain, amount_local, currency, amount_usd6, sent_on, sent_at, doc_type, order_no, duplicate_of, purchase_id, category, facts)
    VALUES (${amy}::uuid, ${id}, 'new', ${o.state ?? 'read'}, ${o.shop ?? 'Uber'}, 'uber.com', ${usd}, 'USD', ${usd * 1e6}, ${o.on ?? '2026-12-10'}, ${o.at ?? '2026-12-10T10:00:00Z'}, 'invoice', ${o.order ?? null}, ${o.dup ?? null}, ${o.purchase ?? null}::uuid, 'transport', ${sql.json({ items: o.items ?? [{ name: 'Ride', qty: 1 }] } as never)})`;
}
const seen = async (q = 'from=2026-12-01&to=2026-12-31') => (await call('GET', `/insights?${q}`)).body;
const receipts = async () => (await call('GET', '/receipts')).body;
const rows = async () => (await receipts()).groups.flatMap((g: any) => g.rows);

describe('shops', () => {
  it('one company, however its name is written', () => {
    for (const n of ['Tesla, Inc.', 'Tesla Energy', 'TESLA']) expect(brandOf(n)?.id, n).toBe('tesla');
    expect(brandOf('Swiggy Instamart')?.id).toBe('swiggy-instamart'); expect(brandOf('Bundl Technologies Pvt. Ltd.')?.id).toBe('swiggy');
    expect(brandOf('Amazon Web Services')?.id).toBe('aws'); expect(brandOf('Domino’s')?.id).toBe('dominos');
  });
  it('never guesses from half a name, or from a service that sends other shops’ receipts', () => {
    for (const n of ['Target Opticians', 'Apple Tree Nursery', 'Blue Box Cafe', '', null]) expect(brandOf(n), String(n)).toBeNull();
    expect(brandOf('Some Studio', 'stripe.com')).toBeNull(); expect(brandOf('Your order', 'swiggy.in')?.id).toBe('swiggy');
  });
  it('every logo in the list is a file we serve, and no id or name is used twice', () => {
    expect(new Set(BRANDS.map((b) => b.id)).size).toBe(BRANDS.length);
    for (const b of BRANDS) if (b.logo) expect(existsSync(join(import.meta.dirname, '../../frontend/public', b.logo)), b.id).toBe(true);
    expect(shopFace('Receipt')).toEqual({ shop: '' });
  });
  it('sorts hand-added purchases by what they are', () => {
    expect(['air cushioned sneaker', 'smartphone', 'cloud computing infrastructure', 'home battery storage', 'graphics processing unit'].map((c) => categoryOf(null, c))).toEqual(['fashion', 'electronics', 'software', 'home', 'electronics']);
    expect([categoryOf('Swiggy', null), categoryOf(null, 'mystery')]).toEqual(['eating_out', 'other']);
  });
});

describe('insights', () => {
  it('one receipt snapped twice under two shop names counts once', async () => {
    const items = [{ name: 'Powerwall 3', qty: 1 }, { name: 'Wall Connector', qty: 1 }];
    await buy({ shop: 'Tesla Energy', usd: 10_611, items }); await buy({ shop: 'Tesla, Inc.', usd: 10_611, items, minutes: 5 });
    expect(await seen()).toMatchObject({ spentUsd6: '10611000000', purchases: 1, copies: 1, taxUsd6: '5000000', shops: [{ name: 'Tesla', usd6: '10611000000', count: 1, brand: 'tesla', logo: '/brands/tesla.svg' }] });
  });
  it('twelve pairs on one receipt are one order, and the most often bought comes first', async () => {
    await buy({ items: [{ name: 'Air Max 90', qty: 12 }] });
    await buy({ shop: 'Croma', on: '2026-12-11', items: [{ name: 'USB cable', qty: 1 }] }); await buy({ shop: 'Croma', on: '2026-12-12', items: [{ name: 'USB Cable', qty: 1 }] });
    expect((await seen()).products).toEqual([{ name: 'USB cable', qty: 2, orders: 2 }, { name: 'Air Max 90', qty: 12, orders: 1 }]);
  });
  it('different days, prices or things stay separate, and so do two emails at one price', async () => {
    await buy(); await buy({ on: '2026-12-11' }); await buy({ usd: 101 }); await buy({ shop: 'Adidas', items: [{ name: 'Samba' }] });
    await mail('a'); await mail('b');
    expect(await seen()).toMatchObject({ purchases: 6, copies: 0 });
  });
  it('a snapped receipt of a Gmail invoice counts once, and the user can say it is not a copy', async () => {
    await mail('a'); const id = await buy({ shop: 'Uber', usd: 20 });
    expect(await seen()).toMatchObject({ purchases: 1, spentUsd6: '20000000' });
    expect(await rows()).toMatchObject([{ id, copyOf: 'a', copyOfInvoice: true }]);
    expect((await call('POST', `/receipts/${id}/keep`, {}, bobSid)).status).toBe(404);
    expect((await call('POST', `/receipts/${id}/keep`, {})).status).toBe(204);
    expect(await seen()).toMatchObject({ purchases: 2, spentUsd6: '40000000' }); expect((await rows())[0].copyOf).toBeUndefined();
  });
  it('a purchase made from an invoice counts through the invoice, or by itself once that is forgotten', async () => {
    const id = await buy({ source: 'gmail', gmail: 'a', shop: 'Uber', usd: 20 }); await mail('a', { purchase: id });
    expect((await seen()).purchases).toBe(1);
    await call('DELETE', '/gmail/invoices/a'); expect((await seen()).purchases).toBe(1);
  });
  it('hand-added rows get a category, and a missing shop is not called "Receipt"', async () => {
    await buy({ shop: 'Receipt', category: 'smartphone', items: [{ name: 'iPhone 17', brand: 'Apple' }] }); await buy({ shop: 'Receipt', on: '2026-12-11', items: [{ name: 'Thing' }] });
    const s = await seen(); expect(s.categories.map((c: any) => c.name).sort()).toEqual(['electronics', 'other']); expect(s.shops.map((x: any) => x.name).sort()).toEqual(['', 'Apple']);
  });
  it('compares with the time before using the same rules', async () => {
    await buy({ on: '2026-11-20' }); await buy({ on: '2026-11-20', minutes: 1 });
    expect((await seen()).previousUsd6).toBe('100000000');
  });
});

describe('changing and removing', () => {
  const dup = async (id: string) => (await getSql()`SELECT duplicate_of AS d, purchase_id AS p FROM gmail_messages WHERE user_id = ${amy}::uuid AND message_id = ${id}`)[0];
  it('forgetting an order keeps its invoice counted, once, with its purchase', async () => {
    const p = await buy({ source: 'gmail', gmail: 'a', shop: 'Uber', usd: 20 });
    await mail('a', { purchase: p }); await mail('b', { dup: 'a', at: '2026-12-10T11:00:00Z' }); await mail('c', { dup: 'a', at: '2026-12-10T12:00:00Z' });
    expect((await seen()).purchases).toBe(1);
    await call('POST', '/gmail/invoices/bulk', { action: 'forget', ids: ['a'] });
    expect(await dup('b')).toEqual({ d: null, p }); expect(await dup('c')).toMatchObject({ d: 'b' }); expect((await seen()).purchases).toBe(1);
    await call('DELETE', '/gmail/invoices/b'); expect(await dup('c')).toEqual({ d: null, p }); expect((await seen()).purchases).toBe(1);
    await call('POST', '/gmail/invoices/bulk', { action: 'forget', ids: ['c'] }); await call('DELETE', `/receipts/${p}`); expect((await seen()).purchases).toBe(0);
  });
  it('an invoice still under "Check these" doesn’t hide the copy that was read', async () => {
    await mail('a', { state: 'check' }); await mail('b', { dup: 'a' });
    expect((await seen()).purchases).toBe(1);
  });
  it('correcting the total makes it its own purchase; correcting anything else does not', async () => {
    await mail('a'); await mail('b', { dup: 'a' }); await mail('c', { dup: 'a', at: '2026-12-10T12:00:00Z' });
    const fix = (id: string, total: string) => call('PATCH', `/gmail/invoices/${id}`, { shop: 'Uber', total, currency: 'USD', date: '2026-12-10', category: 'travel' });
    await fix('b', '20'); expect(await dup('b')).toMatchObject({ d: 'a' });
    await fix('a', '30'); expect([await dup('a'), await dup('b'), await dup('c')]).toMatchObject([{ d: null }, { d: null }, { d: 'b' }]);
    expect(await seen()).toMatchObject({ purchases: 2, spentUsd6: '50000000' });
  });
  it('deleting a purchase wipes every field, frees its invoice, and only works for its owner', async () => {
    const id = await buy({ source: 'gmail', gmail: 'a', shop: 'Uber', usd: 20 }); await mail('a', { purchase: id });
    expect((await call('DELETE', `/receipts/${id}`, undefined, bobSid)).status).toBe(404); expect((await call('DELETE', '/receipts/nope')).status).toBe(404);
    expect((await call('DELETE', `/receipts/${id}`)).status).toBe(204);
    expect((await getSql()`SELECT status, shop, items, details, analysis FROM purchases WHERE id = ${id}::uuid`)[0]).toEqual({ status: 'deleted', shop: null, items: null, details: null, analysis: null });
    expect(await dup('a')).toEqual({ d: null, p: null }); expect((await seen()).purchases).toBe(1); expect(await rows()).toEqual([]);
  });
});

describe('the purchases list', () => {
  it('says "in jars" only for confirmed money, and counts every row once', async () => {
    await buy({ status: 'saved', usd: 10 }); await buy({ status: 'ready', usd: 20 }); await buy({ status: 'not_listed', usd: 30 }); await buy({ status: 'skipped', usd: 40 }); await buy({ status: 'needs_review', usd: 50 });
    const r = await receipts();
    expect(r.stats).toEqual({ count: 5, spentUsd6: '150000000', putToWorkUsd6: '500000' });
    expect(Object.fromEntries(r.groups[0].rows.map((x: any) => [x.amountUsd6, x.status]))).toEqual({ 10000000: 'in_jar', 20000000: 'to_confirm', 30000000: 'to_confirm', 40000000: 'skipped', 50000000: 'needs_review' });
    expect((await seen()).spentUsd6).toBe(r.stats.spentUsd6);
  });
  it('the confirmed one is kept as the original, the unconfirmed one is the copy', async () => {
    const open = await buy(), saved = await buy({ status: 'saved', minutes: 3 });
    expect((await rows()).find((r: any) => r.id === open)).toMatchObject({ copyOf: saved, copyOfInvoice: false, shop: 'Nike', logo: '/brands/nike.svg', items: 1 });
    expect((await receipts()).stats).toMatchObject({ count: 1, spentUsd6: '100000000' });
  });
  it('shows more than fifty', async () => { for (let i = 0; i < 60; i++) await buy({ usd: i + 1 }); expect((await receipts()).stats.count).toBe(60); });
});

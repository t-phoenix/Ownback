/** A receipt with many products: every one reaches the jury, and money follows what each one cost. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ ogChat: vi.fn() }));
vi.mock('../src/lib/og/client.js', async (orig) => ({ ...(await orig<object>()), ogChat: h.ogChat }));
vi.mock('../src/lib/og/models.js', async (orig) => { const m = await orig<typeof import('../src/lib/og/models.js')>(); return { ...m, healthyJuryModels: async () => m.JURY_MODELS }; });
vi.mock('../src/lib/match/buyable.js', () => ({ checkBuyable: async (assetId: string) => (['co:apple', 'co:nvidia', 'co:pepsico'].includes(assetId) ? { assetId, buyable: true, symbol: 'X', mint: 'm', decimals: 8 } : { assetId, buyable: false }) }));

const { createApp } = await import('../src/app.js');
const { getSql } = await import('../src/db/client.js');
const { createSession } = await import('../src/lib/http.js');
const { newId } = await import('../src/lib/ids.js');
const { analysePurchase, productsOf } = await import('../src/lib/og/read.js');
const { splitBasket } = await import('../src/lib/split.js');
const { unitsFor } = await import('../src/lib/credit.js');
const { addUser, testDb } = await import('./helpers/db.js');

const env = { ...process.env }, rules = { rate_bps: 500, fallback_asset: 'idx:sp500', split_maker: 70, split_behind: 20, split_materials: 10 };
let stop: () => Promise<void>, app: ReturnType<typeof createApp>, amy: string, sid: string;
beforeAll(async () => { Object.assign(process.env, { MOCK_CHAIN: '1', SESSION_SECRET: 'test' }); stop = (await testDb()).stop; app = createApp(); amy = await addUser(); sid = await createSession(amy); await getSql()`INSERT INTO rules (user_id) VALUES (${amy}::uuid) ON CONFLICT DO NOTHING`; }, 60_000);
afterAll(async () => { await stop(); process.env = env; });

const MAKER: [RegExp, object][] = [[/iphone/i, { name: 'Apple', ticker: 'AAPL', why: 'Designs it.' }], [/geforce/i, { name: 'NVIDIA', ticker: 'NVDA', why: 'Makes it.' }], [/chips/i, { name: 'PepsiCo', ticker: 'PEP', why: 'Owns Lay’s.' }], [/./, { name: 'Private Maker', ticker: null, why: 'Family firm.' }]];
let asked: string[] = [];
const juror = (text: string, skip?: number) => ({ products: [...text.matchAll(/^(\d+)\. (.*)$/gm)].filter((m) => Number(m[1]) !== skip).map((m) => ({ n: Number(m[1]), parent: MAKER.find(([re]) => re.test(m[2]!))![1], enablers: [], commodities: [] })) });
const reply = (o: unknown) => ({ content: JSON.stringify(o), requestId: 'r', model: 'm', provider: 'p', latencyMs: 1, raw: {} });
beforeEach(() => { asked = []; h.ogChat.mockReset(); h.ogChat.mockImplementation(async (o: any) => { asked.push(o.messages[1].content); return reply(juror(o.messages[1].content)); }); });

const line = (name: string, lineTotal?: string, qty = 1) => ({ name, qty, ...(lineTotal ? { lineTotal } : {}) });
async function add(items: ReturnType<typeof line>[], total: string) {
  const id = newId();
  await getSql()`INSERT INTO purchases (id, user_id, source, status) VALUES (${id}::uuid, ${amy}::uuid, 'gmail', 'reading')`;
  return { id, ...(await analysePurchase(id, amy, rules, { merchant: 'Instamart', currency: 'USD', total, items }, 1)) };
}
const money = async (id: string) => Object.fromEntries((await getSql()<{ a: string; u: string; r: string }[]>`SELECT asset_id AS a, amount_usd6::text AS u, role AS r FROM allocations WHERE purchase_id = ${id}::uuid`).map((x) => [x.a, [x.r, Number(x.u) / 1e6]]));
const call = async (method: string, path: string, body?: unknown) => { const r = await app.request(`/api${path}`, { method, headers: { authorization: `Bearer ${sid}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); return (await r.json()) as any; };

describe('many products', () => {
  it('each product funds its own maker, by price', async () => {
    const p = await add([line('iPhone 17', '600'), line('GeForce RTX', '300'), line('Lays chips', '100')], '1000');
    expect(p.status).toBe('ready'); expect(asked.length).toBe(3); // three jurors, one question each
    expect(await money(p.id)).toEqual({ 'co:apple': ['maker', 30], 'co:nvidia': ['maker', 15], 'co:pepsico': ['maker', 5] });
    const j = await call('GET', `/purchases/${p.id}`);
    expect(j.analysis.products.map((x: any) => [x.name, x.parent.name])).toEqual([['iPhone 17', 'Apple'], ['GeForce RTX', 'NVIDIA'], ['Lays chips', 'PepsiCo']]);
    expect([j.analysis.parent.name, j.analysis.enablers.map((x: any) => x.name)]).toEqual(['Apple', ['NVIDIA', 'PepsiCo']]); // what older apps read
  });
  it('a product nobody can buy into goes to the fallback, not to the others', async () => {
    const p = await add([line('iPhone 17', '50'), line('Local jam', '50')], '100');
    expect(await money(p.id)).toEqual({ 'co:apple': ['maker', 2.5], 'idx:sp500': ['fallback', 2.5] });
  });
  it('known products are not asked again', async () => {
    await add([line('iPhone 17', '1'), line('Lays chips', '1')], '2'); expect(asked).toEqual([]);
    await add([line('iPhone 17', '1'), line('Brand new thing', '1')], '2'); expect(asked[0]).not.toMatch(/iPhone/); expect(asked[0]).toMatch(/Brand new thing/);
  });
  it('twenty-five products go in three rounds, and a juror who skips one only loses that vote', async () => {
    let n = 0; h.ogChat.mockImplementation(async (o: any) => { asked.push(o.messages[1].content); return reply(juror(o.messages[1].content, n++ % 3 === 0 ? 2 : undefined)); });
    const p = await add(Array.from({ length: 25 }, (_, i) => line(`Odd item ${i}`, '4')), '100');
    expect(asked.length).toBe(9); expect(p.status).toBe('not_listed');
    const { products } = (await call('GET', `/purchases/${p.id}`)).analysis; expect(products.length).toBe(25); expect(products.every((x: any) => x.parent)).toBe(true);
  });
  it('the AI being down never leaves it half done', async () => {
    h.ogChat.mockRejectedValue(new Error('down')); expect((await add([line('Zeta one', '1'), line('Zeta two', '1')], '2')).status).toBe('read_failed');
  });
  it('changing the split keeps each product’s share; picking one company replaces them', async () => {
    const p = await add([line('iPhone 17', '600'), line('Lays chips', '400')], '1000');
    await call('PUT', `/purchases/${p.id}/split`, { maker: 80, behind: 10, materials: 10, saveForFuture: false });
    expect(await money(p.id)).toEqual({ 'co:apple': ['maker', 30], 'co:pepsico': ['maker', 20] });
    await call('PUT', `/purchases/${p.id}/match`, { companyId: 'co:nvidia' });
    expect(await money(p.id)).toEqual({ 'co:nvidia': ['maker', 50] }); expect((await call('GET', `/purchases/${p.id}`)).analysis.products).toBeUndefined();
  });
});

describe('sums', () => {
  it('the same product on two lines is one, and a missing price counts as an average one', () => {
    expect(productsOf([line('Milk', '10'), line('milk', '20', 2), line('Bread'), line('Eggs', '60')]).map((p) => [p.item.name, p.qty, p.weight])).toEqual([['Eggs', 1, 6000], ['Bread', 1, 4500], ['Milk', 3, 3000]]);
    expect(productsOf([line('A'), line('B')]).map((p) => p.weight)).toEqual([1, 1]);
  });
  it('always adds up to the cent, however many companies and however small the amount', () => {
    for (let n = 1; n <= 40; n++) for (const usd of [1n, 7n, 333n, 99_999n]) {
      const { investUsd6, rows } = splitBasket({ amountUsd6: usd * 1_000_000n, rateBps: 500, split: { maker: 70, behind: 20, materials: 10 }, fallbackAsset: 'idx:sp500', parts: Array.from({ length: n }, (_, i) => ({ weight: 1 + i * 977, ...(i % 3 ? { maker: `co:${i}` } : {}), behind: i % 2 ? [`co:x${i}`, 'co:shared'] : [], materials: i % 4 ? [] : ['mat:gold'] })) });
      expect(rows.reduce((a, r) => a + r.amountUsd6, 0n)).toBe(investUsd6); expect(rows.length).toBeLessThanOrEqual(12); expect(rows.every((r) => r.amountUsd6 > 0n && r.amountUsd6 % 10_000n === 0n)).toBe(true); expect(new Set(rows.map((r) => r.assetId)).size).toBe(rows.length);
    }
  });
  it('ten products cost the same as one', () => expect([0, 1, 10, 11, 30, 99].map((n) => unitsFor('match', n))).toEqual([1, 1, 1, 2, 3, 3]));
});

/** Jars belong to one person, are saved once, can be cancelled, and can't be spent past what's in them. */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getSql } from '../src/db/client.js';
import { debitJars } from '../src/lib/buy-pipeline.js';
import { createSession } from '../src/lib/http.js';
import { newId } from '../src/lib/ids.js';
import { addUser, testDb } from './helpers/db.js';

const env = { ...process.env };
let stop: () => Promise<void>, app: ReturnType<typeof createApp>, amy: string, bob: string, amySid: string, bobSid: string;
beforeAll(async () => {
  Object.assign(process.env, { MOCK_CHAIN: '1', SESSION_SECRET: 'test' });
  stop = (await testDb()).stop; app = createApp();
  amy = await addUser(); bob = await addUser(); amySid = await createSession(amy); bobSid = await createSession(bob);
}, 60_000);
afterAll(async () => { await stop(); process.env = env; });

const post = async (path: string, sid: string) => { const r = await app.request(`/api${path}`, { method: 'POST', headers: { authorization: `Bearer ${sid}`, 'content-type': 'application/json' }, body: '{}' }); return { status: r.status, body: (await r.json()) as any }; };
async function purchase(user: string, amount: bigint, status = 'confirming', asset = 'co:apple') {
  const id = newId(), sql = getSql();
  await sql`INSERT INTO purchases (id, user_id, source, status, amount_usd6, invest_usd6) VALUES (${id}::uuid, ${user}::uuid, 'typed', ${status}, 1000000, ${amount.toString()}::bigint)`;
  await sql`INSERT INTO allocations (id, purchase_id, asset_id, role, amount_usd6, saved_usd6) VALUES (${newId()}::uuid, ${id}::uuid, ${asset}, 'maker', ${amount.toString()}::bigint, ${status === 'saved' ? amount.toString() : '0'}::bigint)`;
  return id;
}
const jar = async (id: string) => { const [a] = await getSql()<{ s: string; b: string }[]>`SELECT saved_usd6::text AS s, bought_usd6::text AS b FROM allocations WHERE purchase_id = ${id}::uuid`; return [a!.s, a!.b]; };

it('only the owner can save a purchase into jars', async () => {
  const id = await purchase(amy, 500n);
  expect((await post(`/purchases/${id}/confirm/submitted`, bobSid)).status).toBe(404);
  expect(await jar(id)).toEqual(['0', '0']);
  expect((await post(`/purchases/${id}/confirm/submitted`, amySid)).status).toBe(200);
  expect(await jar(id)).toEqual(['500', '0']);
});
it('cancel empties the jar, keeps what was bought, and saving again does not refill it', async () => {
  const id = await purchase(amy, 700n, 'saved', 'co:nvidia');
  await debitJars(amy, 'co:nvidia', 200n);
  expect((await post('/jars/co:nvidia/cancel', bobSid)).body.releasedUsd6).toBe('0');
  expect((await post('/jars/co:nvidia/cancel', amySid)).body).toEqual({ ok: true, releasedUsd6: '500' });
  expect((await post(`/purchases/${id}/confirm/submitted`, amySid)).status).toBe(200);
  expect(await jar(id)).toEqual(['200', '200']);
});
it('refuses to save something that was never confirmed', async () => {
  const id = await purchase(amy, 100n, 'ready');
  expect((await post(`/purchases/${id}/confirm/submitted`, amySid)).status).toBe(400);
});
it('two buys at once never take more than the jar holds', async () => {
  const id = await purchase(bob, 1000n, 'saved');
  await Promise.all([debitJars(bob, 'co:apple', 700n), debitJars(bob, 'co:apple', 700n)]);
  expect(await jar(id)).toEqual(['1000', '1000']);
});
it('a jar whose money is moving can be neither cancelled nor bought again', async () => {
  await purchase(bob, 900n, 'saved', 'co:tesla');
  const b = newId(), sql = getSql();
  await sql`INSERT INTO buy_batches (id, trigger, user_id, domain, status, total_usd6, started_at) VALUES (${b}::uuid, 'user', ${bob}::uuid, 5, 'attesting', 900, now())`;
  await sql`INSERT INTO buy_entries (id, batch_id, user_id, asset_id, status, amount_usd6, item_index, venue) VALUES (${newId()}::uuid, ${b}::uuid, ${bob}::uuid, 'co:tesla', 'quoted', 900, 0, 'jupiter')`;
  expect((await post('/jars/co:tesla/cancel', bobSid)).body.error.details.reason).toBe('buy_running');
  const q = newId();
  await sql`INSERT INTO quotes (id, user_id, payload, expires_at) VALUES (${q}::uuid, ${bob}::uuid, ${sql.json({ rows: [{ assetId: 'co:tesla', amountUsd6: '900' }], totalUsd6: '900', source: 'jar' })}, now() + interval '1 minute')`;
  const r = await app.request('/api/buys', { method: 'POST', headers: { authorization: `Bearer ${bobSid}`, 'content-type': 'application/json', 'Idempotency-Key': createHash('md5').update(q).digest('hex') }, body: JSON.stringify({ quoteId: q }) });
  expect(((await r.json()) as any).error.details.reason).toBe('buy_running');
});

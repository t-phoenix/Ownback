/** A real Postgres engine in memory with every migration applied. TEST_DATABASE_URL points at a normal server instead. */
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import postgres from 'postgres';
import { closeDb, getSql } from '../../src/db/client.js';
import { newId } from '../../src/lib/ids.js';

const dir = join(import.meta.dirname, '../../../database/migrations');

const freePort = () => new Promise<number>((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)); }); });

async function migrate(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql.unsafe('CREATE TABLE schema_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    await sql.begin(async (tx) => { await tx.unsafe(readFileSync(join(dir, f), 'utf8')); await tx`INSERT INTO schema_migrations (filename) VALUES (${f})`; });
  }
  await sql.end();
}

/** `use`: make it the app's own database. */
export async function testDb({ use = true } = {}): Promise<{ url: string; stop: () => Promise<void> }> {
  const server = process.env.TEST_DATABASE_URL;
  let url: string, done = async () => {};
  if (server) {
    const name = `t_${newId().replace(/-/g, '')}`;
    const root = postgres(server, { max: 1 });
    await root.unsafe(`CREATE DATABASE ${name}`);
    url = server.replace(/\/[^/]*$/, `/${name}`);
    done = async () => { await root.unsafe(`DROP DATABASE ${name} WITH (FORCE)`); await root.end(); };
  } else {
    const db = await PGlite.create({ extensions: { pgcrypto } });
    const port = await freePort();
    const s = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 4 });
    await s.start();
    url = `postgres://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
    done = async () => { await s.stop(); await db.close(); };
    // One connection: code that forgets to pass `tx` inside a transaction hangs here instead of in production.
    if (use) process.env.DB_POOL_MAX = '1';
  }
  await migrate(url);
  if (use) process.env.DATABASE_URL = url;
  return { url, stop: async () => { if (use) await closeDb(); await done(); } };
}

let n = 0;
/** Signed up 10 days ago, with a mock Privy login. */
export async function addUser(o: { did?: string; evm?: string; name?: string; referredBy?: string; daysOld?: number } = {}): Promise<string> {
  const id = newId();
  n += 1;
  await getSql()`INSERT INTO users (id, auth_kind, email, display_name, evm_address, sol_address, referral_code, referred_by, privy_did, created_at)
    VALUES (${id}::uuid, 'google', ${`u${n}@example.test`}, ${o.name ?? `User${n}`}, ${o.evm ?? `0x${String(n).padStart(40, '0')}`}, ${null}, ${`T${id.slice(-10).toUpperCase()}`}, ${o.referredBy ?? null}, ${o.did ?? `did:test:${id}`}, now() - make_interval(days => ${o.daysOld ?? 10}))`;
  return id;
}

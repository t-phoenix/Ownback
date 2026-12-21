/**
 * Whole-database copy, for when the database itself is lost (docs/20 § If something breaks).
 *   npm run db:backup -- <folder>     writes ownback-<time>.json.gz
 *   npm run db:restore -- <file>      into a new, empty database that `npm run db:migrate` has just set up
 * The file holds user data: keep it private.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import postgres, { type Sql, type TransactionSql } from 'postgres';

type Dump = { at: string; migrations: string[]; tables: { name: string; count: number; rows: string }[] };

/** Every table except the migration list, parents before children. */
async function tables(q: Sql | TransactionSql): Promise<string[]> {
  const all = (await q<{ t: string }[]>`SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations' ORDER BY 1`).map((r) => r.t);
  const links = await q<{ child: string; parent: string }[]>`
    SELECT c.relname AS child, p.relname AS parent FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_class p ON p.oid = k.confrelid
    WHERE k.contype = 'f' AND k.connamespace = 'public'::regnamespace AND k.conrelid <> k.confrelid`;
  const out: string[] = [];
  while (out.length < all.length) {
    const next = all.filter((t) => !out.includes(t) && links.every((l) => l.child !== t || out.includes(l.parent)));
    if (!next.length) throw new Error('tables reference each other in a circle');
    out.push(...next);
  }
  return out;
}
const migrations = async (q: Sql | TransactionSql) => (await q<{ f: string }[]>`SELECT filename AS f FROM schema_migrations ORDER BY 1`).map((r) => r.f);

export async function backup(sql: Sql): Promise<Buffer> {
  // One snapshot, so a payment made while this runs can't be half in the file.
  const dump = await sql.begin('isolation level repeatable read read only', async (tx): Promise<Dump> => {
    const out: Dump['tables'] = [];
    // Rows stay as Postgres's own text: JavaScript would round large numbers.
    // shortcut: a whole table in memory; past ~200 MB in one table switch to pg_dump.
    for (const name of await tables(tx)) {
      const [r] = await tx<{ n: number; rows: string }[]>`SELECT count(*)::int AS n, COALESCE(json_agg(t), '[]')::text AS rows FROM ${tx(name)} t`;
      out.push({ name, count: r!.n, rows: r!.rows });
    }
    return { at: new Date().toISOString(), migrations: await migrations(tx), tables: out };
  });
  return gzipSync(JSON.stringify(dump));
}

export async function restore(sql: Sql, file: Buffer): Promise<Record<string, number>> {
  const dump = JSON.parse(gunzipSync(file).toString()) as Dump;
  return sql.begin(async (tx) => {
    if ((await tx`SELECT 1 FROM users LIMIT 1`).length) throw new Error('This database already has users. Restore only into a new, empty one.');
    if (JSON.stringify(await migrations(tx)) !== JSON.stringify(dump.migrations)) throw new Error('Different migrations. Check out the code from the day of the backup, migrate, restore, then update.');
    const here = await tables(tx);
    await tx`TRUNCATE ${tx(here)} CASCADE`; // only what the migrations themselves put in
    const counts: Record<string, number> = {};
    for (const t of dump.tables) {
      const r = await tx`INSERT INTO ${tx(t.name)} OVERRIDING SYSTEM VALUE SELECT * FROM json_populate_recordset(NULL::${tx(t.name)}, ${t.rows}::text::json)`;
      if (r.count !== t.count) throw new Error(`${t.name}: ${r.count} of ${t.count} rows`);
      counts[t.name] = r.count;
      for (const c of await tx<{ col: string; seq: string }[]>`SELECT column_name AS col, pg_get_serial_sequence(${t.name}, column_name) AS seq FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${t.name} AND pg_get_serial_sequence(${t.name}, column_name) IS NOT NULL`) {
        await tx`SELECT setval(${c.seq}::text::regclass, COALESCE((SELECT max(${tx(c.col)}) FROM ${tx(t.name)}), 0) + 1, false)`;
      }
    }
    return counts;
  });
}

if (process.argv[1]?.endsWith('backup.ts')) {
  const [mode, path] = process.argv.slice(2);
  if (!process.env.DATABASE_URL || !path || (mode !== 'save' && mode !== 'restore')) {
    console.error('npm run db:backup -- <folder>   or   npm run db:restore -- <file>');
    process.exit(1);
  }
  const sql = postgres(process.env.DATABASE_URL, { max: 1 });
  try {
    if (mode === 'save') {
      const data = await backup(sql);
      mkdirSync(path, { recursive: true });
      const file = join(path, `ownback-${new Date().toISOString().replace(/[:.]/g, '-')}.json.gz`);
      writeFileSync(`${file}.part`, data, { mode: 0o600 });
      renameSync(`${file}.part`, file); // a half-written copy never looks finished
      console.log(`saved ${file} (${Math.ceil(data.length / 1024)} KB)`);
    } else {
      console.log('restored', await restore(sql, readFileSync(path)));
    }
  } finally {
    await sql.end();
  }
}

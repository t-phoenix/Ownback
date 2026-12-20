/**
 * Admin desk detail pages (docs/14): charts and tables for one service, loaded only when its page opens.
 * Admin-only and no-store. Owner decision 20 Dec 2026: the desk may list users (email, wallets) and the gas each
 * one was sponsored; nothing here is logged or cached on the device.
 */
import { getSql } from '../db/client.js';
import { loadRelay, solRpc } from './jupiter-swap.js';
import { solPriceUsd6 } from './swap-fee.js';

export type Cell = string | { text: string; url: string };
export type Chart = { title: string; unit: string; kind: 'bar' | 'line'; points: { t: string; v: number }[] };
export type Table = { title: string; columns: string[]; rows: Cell[][]; note?: string };
export type Details = { metrics: { label: string; value: string }[]; charts: Chart[]; tables: Table[]; access?: string };

const empty = (access?: string): Details => ({ metrics: [], charts: [], tables: [], ...(access ? { access } : {}) });
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const when = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const solscanTx = (s: string) => `https://solscan.io/tx/${s}`;
const solscanAcct = (a: string) => `https://solscan.io/account/${a}`;
const arcAddr = (a: string) => `https://explorer.arc.io/address/${a}`;
const mb = (b: number) => `${(b / 1_048_576).toFixed(1)} MB`;

/** Count per UTC day for the last `days` days, oldest first, zero-filled. */
export function perDay(times: number[], days: number, now = Date.now(), weight: (i: number) => number = () => 1): Chart['points'] {
  const out = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) out.set(day(now - i * 86_400_000), 0);
  times.forEach((t, i) => { const k = day(t); if (out.has(k)) out.set(k, out.get(k)! + weight(i)); });
  return [...out].map(([t, v]) => ({ t, v }));
}

// ---- Privy: every user, with email and wallets ----

export type PrivyUser = { did: string; createdAt: number; email: string | null; evm: string | null; sol: string | null };

async function privyUsers(): Promise<PrivyUser[] | null> {
  const appId = process.env.PRIVY_APP_ID || process.env.NEXT_PUBLIC_PRIVY_APP_ID;
  if (!appId || !process.env.PRIVY_APP_SECRET) return null;
  const headers = { Authorization: 'Basic ' + Buffer.from(`${appId}:${process.env.PRIVY_APP_SECRET}`).toString('base64'), 'privy-app-id': appId };
  type Acct = { type: string; email?: string; address?: string; chain_type?: string };
  const users: PrivyUser[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) { // shortcut: stops at 2,000 users; page through on demand past that
    const res = await fetch(`https://auth.privy.io/api/v1/users?limit=100${cursor ? `&cursor=${cursor}` : ''}`, { headers, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`privy ${res.status}`);
    const j = (await res.json()) as { data: { id: string; created_at: number; linked_accounts: Acct[] }[]; next_cursor?: string | null };
    for (const u of j.data) {
      const a = u.linked_accounts;
      users.push({
        did: u.id, createdAt: u.created_at * 1000,
        email: a.find((x) => x.type === 'google_oauth' || x.type === 'email')?.email ?? a.find((x) => x.address?.includes('@'))?.address ?? null,
        evm: a.find((x) => x.type === 'wallet' && x.chain_type === 'ethereum')?.address ?? null,
        sol: a.find((x) => x.type === 'wallet' && x.chain_type === 'solana')?.address ?? null,
      });
    }
    if (!j.next_cursor || !j.data.length) break;
    cursor = j.next_cursor;
  }
  return users.sort((a, b) => b.createdAt - a.createdAt);
}

/** Last time each Privy user used the app, from our sessions (null while the DB is down). */
async function lastSeen(): Promise<Map<string, number> | null> {
  try {
    const rows = await getSql()<{ did: string; seen: Date }[]>`
      SELECT u.privy_did AS did, max(s.last_seen_at) AS seen FROM users u JOIN sessions s ON s.user_id = u.id
      WHERE u.privy_did IS NOT NULL GROUP BY u.privy_did`;
    return new Map(rows.map((r) => [r.did, new Date(r.seen).getTime()]));
  } catch { return null; }
}

// ---- Gas: every Solana tx the relay signed, what it cost us, and for whom ----

export type Sponsored = { sig: string; at: number; ok: boolean; lamports: number; payer: boolean; signed: boolean; user: string | null; kind: string };

/** What the relay spent on one tx: its own balance drop (fee + any rent it fronted). */
export function relayCost(keys: string[], pre: number[], post: number[], relay: string): { lamports: number; payer: boolean } {
  const i = keys.indexOf(relay);
  return i < 0 ? { lamports: 0, payer: false } : { lamports: Math.max(0, (pre[i] ?? 0) - (post[i] ?? 0)), payer: i === 0 };
}

async function kindsBySig(sigs: string[]): Promise<Map<string, string>> {
  if (!sigs.length) return new Map();
  try {
    const rows = await getSql()<{ sig: string; kind: string }[]>`
      SELECT venue_tx AS sig, 'Buy' AS kind FROM buy_entries WHERE venue_tx = ANY(${sigs})
      UNION ALL SELECT venue_tx, 'Sell' FROM sells WHERE venue_tx = ANY(${sigs})
      UNION ALL SELECT sol_tx, 'Move to Arc' FROM withdrawals WHERE sol_tx = ANY(${sigs})
      UNION ALL SELECT tx_sig, 'Loan: ' || kind FROM loan_ops WHERE tx_sig = ANY(${sigs})`;
    return new Map(rows.map((r) => [r.sig, r.kind]));
  } catch { return new Map(); }
}

async function sponsoredTxs(users: PrivyUser[] | null, limit = 200): Promise<{ relay: string; txs: Sponsored[] } | null> {
  const k = loadRelay();
  if (!k) return null;
  const rpc = solRpc(), relay = k.publicKey.toBase58();
  const sigs = await rpc.getSignaturesForAddress(k.publicKey, { limit });
  const bySol = new Map((users ?? []).filter((u) => u.sol).map((u) => [u.sol!, u.email ?? short(u.did)]));
  const txs: Sponsored[] = [];
  for (let i = 0; i < sigs.length; i += 50) { // one JSON-RPC batch per 50
    const chunk = sigs.slice(i, i + 50);
    const got = await rpc.getTransactions(chunk.map((s) => s.signature), { maxSupportedTransactionVersion: 0 });
    got.forEach((t, j) => {
      const s = chunk[j]!;
      if (!t?.meta) { txs.push({ sig: s.signature, at: (s.blockTime ?? 0) * 1000, ok: !s.err, lamports: 0, payer: false, signed: true, user: null, kind: '' }); return; }
      const keys = t.transaction.message.getAccountKeys({ accountKeysFromLookups: t.meta.loadedAddresses }).keySegments().flat().map((p) => p.toBase58());
      const signers = keys.slice(0, t.transaction.message.header.numRequiredSignatures);
      const cost = relayCost(keys, t.meta.preBalances, t.meta.postBalances, relay);
      const userKey = signers.find((x) => x !== relay && bySol.has(x));
      txs.push({ sig: s.signature, at: (t.blockTime ?? s.blockTime ?? 0) * 1000, ok: !t.meta.err, ...cost, signed: signers.includes(relay), user: userKey ? bySol.get(userKey)! : null, kind: '' });
    });
  }
  const kinds = await kindsBySig(txs.map((t) => t.sig));
  for (const t of txs) t.kind = kinds.get(t.sig) ?? (t.signed ? 'Transaction' : 'Incoming (top-up)');
  return { relay, txs };
}

// ---- Render: deploys and instance metrics ----

async function renderDetails(): Promise<Details> {
  const key = process.env.RENDER_API_KEY, id = process.env.RENDER_SERVICE_ID;
  if (!key || !id) return empty('Deploy history and CPU/memory charts need RENDER_API_KEY (Render → Account settings → API keys). RENDER_SERVICE_ID is set by Render itself.');
  const h = { Authorization: `Bearer ${key}`, Accept: 'application/json' };
  const get = async <T>(p: string): Promise<T> => {
    const r = await fetch(`https://api.render.com/v1/${p}`, { headers: h, signal: AbortSignal.timeout(8_000) });
    if (!r.ok) throw new Error(`render ${r.status}`);
    return (await r.json()) as T;
  };
  const end = new Date(), start = new Date(end.getTime() - 24 * 3_600_000);
  const range = `resource=${id}&startTime=${start.toISOString()}&endTime=${end.toISOString()}&resolutionSeconds=3600`;
  type Series = { values?: { timestamp: string; value: number }[] }[];
  const series = (s: Series | null, scale = 1) => (s?.[0]?.values ?? []).map((v) => ({ t: v.timestamp, v: v.value * scale }));
  const [svc, deploys, cpu, mem, http] = await Promise.all([
    get<{ name?: string; serviceDetails?: { plan?: string; region?: string } }>(`services/${id}`).catch(() => null),
    get<{ deploy: { commit?: { id?: string; message?: string }; status: string; trigger?: string; createdAt: string; finishedAt?: string } }[]>(`services/${id}/deploys?limit=15`).catch(() => null),
    get<Series>(`metrics/cpu?${range}`).catch(() => null),
    get<Series>(`metrics/memory?${range}`).catch(() => null),
    get<Series>(`metrics/http-requests?${range}`).catch(() => null),
  ]);
  const d: Details = empty(svc ? undefined : 'The Render API key was refused, or RENDER_SERVICE_ID is wrong.');
  if (svc?.serviceDetails) d.metrics.push({ label: 'Plan', value: svc.serviceDetails.plan ?? '?' }, { label: 'Region', value: svc.serviceDetails.region ?? '?' });
  if (cpu) d.charts.push({ title: 'CPU, last 24 h', unit: 'CPU', kind: 'line', points: series(cpu) });
  if (mem) d.charts.push({ title: 'Memory, last 24 h', unit: 'MB', kind: 'line', points: series(mem, 1 / 1_048_576) });
  if (http) d.charts.push({ title: 'HTTP requests per hour', unit: 'requests', kind: 'bar', points: series(http) });
  if (deploys) d.tables.push({
    title: 'Deploys', columns: ['Started', 'Status', 'Commit', 'Trigger', 'Took'],
    rows: deploys.map(({ deploy: x }) => [
      when(Date.parse(x.createdAt)), x.status.replace(/_/g, ' '),
      x.commit?.id ? { text: `${x.commit.id.slice(0, 7)} ${(x.commit.message ?? '').split('\n')[0]!.slice(0, 60)}`, url: `https://github.com/t-phoenix/Ownback/commit/${x.commit.id}` } : '—',
      x.trigger?.replace(/_/g, ' ') ?? '—',
      x.finishedAt ? `${Math.round((Date.parse(x.finishedAt) - Date.parse(x.createdAt)) / 1000)} s` : '—',
    ]),
  });
  return d;
}

// ---- Neon: this period's usage, computes, branches ----

async function neonDetails(): Promise<Details> {
  const key = process.env.NEON_API_KEY, id = process.env.NEON_PROJECT_ID;
  if (!key || !id) return empty('Needs NEON_API_KEY and NEON_PROJECT_ID. Daily usage history is a paid-plan API (Launch and up).');
  const get = async <T>(p: string): Promise<T> => {
    const r = await fetch(`https://console.neon.tech/api/v2/projects/${id}${p}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
    if (!r.ok) throw new Error(`neon ${r.status}`);
    return (await r.json()) as T;
  };
  type Ep = { id: string; branch_id: string; current_state: string; autoscaling_limit_min_cu: number; autoscaling_limit_max_cu: number; suspend_timeout_seconds: number; last_active?: string };
  type Br = { id: string; name: string; logical_size?: number; compute_time_seconds?: number; active_time_seconds?: number; primary?: boolean };
  const [{ project: p }, { endpoints }, { branches }] = await Promise.all([
    get<{ project: { compute_time_seconds?: number; active_time_seconds?: number; data_transfer_bytes?: number; written_data_bytes?: number; quota_reset_at?: string; consumption_period_end?: string } }>(''),
    get<{ endpoints: Ep[] }>('/endpoints'),
    get<{ branches: Br[] }>('/branches'),
  ]);
  const names = new Map(branches.map((b) => [b.id, b.name]));
  return {
    metrics: [
      { label: 'Compute this period', value: `${((p.compute_time_seconds ?? 0) / 3600).toFixed(1)} CU-h of 100 (free)` },
      { label: 'Awake this period', value: `${((p.active_time_seconds ?? 0) / 3600).toFixed(1)} h` },
      { label: 'Data transfer', value: mb(p.data_transfer_bytes ?? 0) },
      { label: 'Data written', value: mb(p.written_data_bytes ?? 0) },
      ...(p.quota_reset_at ? [{ label: 'Quota resets', value: p.quota_reset_at.slice(0, 10) }] : []),
    ],
    charts: [],
    tables: [
      { title: 'Computes', columns: ['Branch', 'State', 'Size (CU)', 'Sleeps after', 'Last active'], rows: endpoints.map((e) => [
        names.get(e.branch_id) ?? e.branch_id, e.current_state, `${e.autoscaling_limit_min_cu}–${e.autoscaling_limit_max_cu}`,
        e.suspend_timeout_seconds > 0 ? `${e.suspend_timeout_seconds} s` : e.suspend_timeout_seconds === 0 ? '5 min (default)' : 'never',
        e.last_active ? when(Date.parse(e.last_active)) : '—',
      ]), note: 'A max size above 0.25 CU uses the free 100 CU-h faster when the app is busy.' },
      { title: 'Branches', columns: ['Name', 'Size', 'Compute', 'Awake'], rows: branches.map((b) => [
        `${b.name}${b.primary ? ' (default)' : ''}`, mb(b.logical_size ?? 0), `${((b.compute_time_seconds ?? 0) / 3600).toFixed(1)} CU-h`, `${((b.active_time_seconds ?? 0) / 3600).toFixed(1)} h`,
      ]) },
    ],
    access: 'Daily usage charts need the consumption-history API, which Neon only opens on paid plans.',
  };
}

// ---- Privy page: users ----

async function privyDetails(): Promise<Details> {
  const [users, seen] = await Promise.all([privyUsers(), lastSeen()]);
  if (!users) return empty('Needs PRIVY_APP_ID and PRIVY_APP_SECRET.');
  const now = Date.now();
  return {
    metrics: [
      { label: 'Signed up', value: String(users.length) },
      { label: 'New, last 7 days', value: String(users.filter((u) => now - u.createdAt < 7 * 86_400_000).length) },
      { label: 'With a Solana wallet', value: String(users.filter((u) => u.sol).length) },
      { label: 'With an Arc wallet', value: String(users.filter((u) => u.evm).length) },
    ],
    charts: [{ title: 'Sign-ups per day, last 30 days', unit: 'users', kind: 'bar', points: perDay(users.map((u) => u.createdAt), 30, now) }],
    tables: [{
      title: 'Users', columns: ['Signed up', 'Email', 'Solana wallet', 'Arc wallet', 'Last seen'],
      rows: users.map((u) => [
        when(u.createdAt), u.email ?? '—',
        u.sol ? { text: short(u.sol), url: solscanAcct(u.sol) } : '—',
        u.evm ? { text: short(u.evm), url: arcAddr(u.evm) } : '—',
        seen ? (seen.get(u.did) ? when(seen.get(u.did)!) : 'never') : 'DB down',
      ]),
      note: 'From Privy. Admin-only; not stored on this device.',
    }],
  };
}

// ---- Gas page: sponsorship ledger ----

async function gasDetails(): Promise<Details> {
  const users = await privyUsers().catch(() => null);
  const led = await sponsoredTxs(users);
  if (!led) return empty('RELAY_SOL_KEY is not set on this server.');
  const spent = led.txs.filter((t) => t.lamports > 0);
  const solUsd6 = await solPriceUsd6().catch(() => 0n);
  const usd = (lamports: number) => (solUsd6 ? ` ($${((lamports / 1e9) * (Number(solUsd6) / 1e6)).toFixed(2)})` : '');
  const sol = (l: number) => `${(l / 1e9).toFixed(5)} SOL`;
  const total = spent.reduce((s, t) => s + t.lamports, 0);
  const per = new Map<string, { n: number; lamports: number; last: number }>();
  for (const t of spent) {
    const k = t.user ?? 'Not matched to a user';
    const r = per.get(k) ?? { n: 0, lamports: 0, last: 0 };
    per.set(k, { n: r.n + 1, lamports: r.lamports + t.lamports, last: Math.max(r.last, t.at) });
  }
  const oldest = led.txs.at(-1)?.at;
  return {
    metrics: [
      { label: 'Sponsored transactions', value: String(spent.length) },
      { label: 'SOL spent by the relay', value: sol(total) + usd(total) },
      { label: 'Users sponsored', value: String([...per.keys()].filter((k) => k !== 'Not matched to a user').length) },
      { label: 'Average per transaction', value: spent.length ? sol(total / spent.length) : '—' },
    ],
    charts: [
      { title: 'Sponsored transactions per day, last 30 days', unit: 'transactions', kind: 'bar', points: perDay(spent.map((t) => t.at), 30) },
      { title: 'SOL spent per day, last 30 days', unit: 'SOL', kind: 'bar', points: perDay(spent.map((t) => t.at), 30, Date.now(), (i) => spent[i]!.lamports / 1e9) },
    ],
    tables: [
      { title: 'By user', columns: ['User', 'Transactions', 'SOL spent', 'Last'], rows: [...per].sort((a, b) => b[1].lamports - a[1].lamports).map(([u, r]) => [u, String(r.n), sol(r.lamports) + usd(r.lamports), when(r.last)]) },
      {
        title: 'Every sponsored transaction', columns: ['When', 'User', 'What', 'Relay paid', 'Result', 'Transaction'],
        rows: led.txs.map((t) => [when(t.at), t.user ?? '—', t.kind, t.lamports ? sol(t.lamports) : '—', t.ok ? 'ok' : 'failed', { text: short(t.sig), url: solscanTx(t.sig) }]),
        note: `Read live from the relay's Solana history (last ${led.txs.length}${oldest ? `, since ${day(oldest)}` : ''}). "Relay paid" is its balance drop: network fee plus any token-account rent it fronted. Users who chose to pay in USDC repaid it in the same transaction.`,
      },
    ],
  };
}

export const DETAIL_IDS = ['render', 'neon', 'privy', 'gas'] as const;
const loaders: Record<(typeof DETAIL_IDS)[number], () => Promise<Details>> = { render: renderDetails, neon: neonDetails, privy: privyDetails, gas: gasDetails };

const hit = new Map<string, { at: number; v: Details }>();
/** One service's detail page; 60 s cache unless `fresh`. Services without one return empty. */
export async function adminDetails(id: string, fresh = false): Promise<Details> {
  const load = loaders[id as keyof typeof loaders];
  if (!load) return empty();
  const c = hit.get(id);
  if (!fresh && c && Date.now() - c.at < 60_000) return c.v;
  let v: Details;
  try { v = await load(); } catch (e) { v = empty(`Couldn't load: ${(e as Error).message.slice(0, 120)}`); }
  hit.set(id, { at: Date.now(), v });
  return v;
}

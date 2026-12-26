/**
 * Service check (public, before sign-in) and admin desk cards (docs/14).
 * Every probe has a short timeout and never throws; a probe that can't run says "unknown", not "down".
 */
import { PublicKey } from '@solana/web3.js';
import { getSql } from '../db/client.js';
import { arcPublic } from './buy-pipeline.js';
import { jupiterPriceUsd6, JUP_BASE } from './jupiter-price.js';
import { solRpc } from './jupiter-swap.js';
import { relayStatus } from './swap-fee.js';
import { envFlag } from './env.js';
import { gmailEnabled, gmailMissing } from './gmail/google.js';
import { CCTP } from '../shared/chains.js';
import { KAMINO_API, KAMINO_XSTOCKS_MARKET } from './lend/venues.js';

export type Tier = 'required' | 'partial' | 'info';
export type Probe = { ok: boolean | null; note?: string };

const WSOL = 'So11111111111111111111111111111111111111112';

export async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error(`timeout ${ms}ms`)), ms); })]);
  } finally {
    clearTimeout(t);
  }
}

async function probe(fn: () => Promise<boolean | string>, ms = 5_000): Promise<Probe> {
  try {
    const r = await withTimeout(fn(), ms);
    return typeof r === 'string' ? { ok: false, note: r } : { ok: r };
  } catch (e) {
    return { ok: false, note: (e as Error).message.slice(0, 120) };
  }
}

const httpOk = (url: string, init?: RequestInit) => async () => (await fetch(url, init)).ok;

// ---- probes shared by the public check and the admin desk ----

export const probes = {
  db: () => probe(async () => { await getSql()`SELECT 1`; return true; }),
  privy: () => probe(async () => {
    const appId = process.env.PRIVY_APP_ID || process.env.NEXT_PUBLIC_PRIVY_APP_ID;
    if (!appId || !process.env.PRIVY_APP_SECRET) return 'not configured';
    return (await fetch(`https://auth.privy.io/api/v1/apps/${appId}/jwks.json`)).ok;
  }),
  og: () => probe(async () => {
    if (!process.env.OG_API_KEY) return 'OG_API_KEY not set';
    const body = (await (await fetch('https://router-api.0g.ai/v1/providers')).json()) as { data?: { is_healthy?: boolean; trust_mode?: string }[] };
    const healthy = (body.data ?? []).filter((p) => p.is_healthy && p.trust_mode === 'private').length;
    return healthy > 0 ? true : 'no healthy private model';
  }),
  gas: () => probe(async () => {
    const r = await relayStatus();
    if (!r) return 'relay key not set';
    return r.ok ? true : 'relay SOL below minimum';
  }),
  jupiter: () => probe(async () => (await jupiterPriceUsd6(WSOL)) !== null),
  iris: () => probe(httpOk(`${CCTP.iris}/v1/publicKeys`)),
  solana: () => probe(async () => (await solRpc().getSlot()) > 0),
  arc: () => probe(async () => (await arcPublic().getBlockNumber()) > 0n),
};

// ---- public service check ----

export type PublicService = { id: string; name: string; tier: Tier; ok: boolean; affects?: string };
export type PublicStatus = { ok: boolean; checkedAt: string; services: PublicService[] };

const PUBLIC: { id: keyof typeof probes | 'api'; name: string; tier: Tier; affects?: string }[] = [
  { id: 'api', name: 'Ownback API', tier: 'required' },
  { id: 'db', name: 'Database', tier: 'required' },
  { id: 'privy', name: 'Sign-in (Privy)', tier: 'required' },
  { id: 'og', name: 'Receipt reading (0G)', tier: 'partial', affects: 'Receipt reading is paused. You can still sign in and type a purchase in.' },
  { id: 'gas', name: 'Gas wallet', tier: 'partial', affects: 'Buying and selling may pause until our gas wallet is topped up.' },
  { id: 'jupiter', name: 'Prices and swaps (Jupiter)', tier: 'partial', affects: 'Prices and swaps may be slow right now.' },
  { id: 'iris', name: 'Circle Iris', tier: 'partial', affects: 'Moves between Arc and Solana may take longer.' },
  { id: 'solana', name: 'Solana RPC', tier: 'partial', affects: 'Solana balances may load slowly.' },
  { id: 'arc', name: 'Arc RPC', tier: 'partial', affects: 'Arc balances and deposits may load slowly.' },
];

/** ok = every required service is up. Partial services only add warnings. */
export function summarize(results: PublicService[]): boolean {
  return results.every((s) => s.tier !== 'required' || s.ok);
}

let statusCache: { at: number; v: PublicStatus } | null = null;
export async function publicStatus(): Promise<PublicStatus> {
  if (statusCache && Date.now() - statusCache.at < 20_000) return statusCache.v;
  const services = await Promise.all(
    PUBLIC.map(async (s) => {
      const ok = s.id === 'api' ? true : (await probes[s.id]()).ok === true;
      return { id: s.id, name: s.name, tier: s.tier, ok, ...(ok || !s.affects ? {} : { affects: s.affects }) };
    }),
  );
  const v = { ok: summarize(services), checkedAt: new Date().toISOString(), services };
  statusCache = { at: Date.now(), v };
  return v;
}

// ---- admin desk ----

export type Card = {
  id: string;
  name: string;
  group: 'Hosting' | 'Data' | 'Auth' | 'AI' | 'Chains' | 'Trading' | 'Gas and money' | 'Tooling';
  tier: Tier;
  what: string;
  status: 'up' | 'warn' | 'down' | 'unknown';
  note?: string;
  metrics: { label: string; value: string }[];
  fund?: { chain: string; token: string; address: string; uri: string };
  links: { label: string; url: string }[];
  accountEmail?: string;
  access?: string;
};

const st = (p: Probe, warnOnly = false): Card['status'] =>
  p.ok === null ? 'unknown' : p.ok ? 'up' : warnOnly ? 'warn' : 'down';

function emails(): Record<string, string> {
  try {
    const v = JSON.parse(process.env.ADMIN_SERVICE_EMAILS || '{}');
    return v && typeof v === 'object' ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

const hostOf = (url: string | undefined) => {
  try { return url ? new URL(url).hostname : null; } catch { return null; }
};

const sol = (lamports: number | bigint) => `${(Number(lamports) / 1e9).toFixed(4)} SOL`;
const usd6 = (v: bigint) => `$${(Number(v) / 1e6).toFixed(2)}`;
const solscan = (a: string) => `https://solscan.io/account/${a}`;
const arcscan = (a: string) => `https://explorer.arc.io/address/${a}`;

async function dbMetrics(): Promise<{ label: string; value: string }[]> {
  const sql = getSql();
  const [r] = await withTimeout(sql<{ users: string; sessions30: string; size: string; runs7: string; runs7ok: string; buys30: string }[]>`
    SELECT
      (SELECT count(*) FROM users)::text AS users,
      (SELECT count(DISTINCT user_id) FROM sessions WHERE created_at > now() - interval '30 days')::text AS sessions30,
      pg_size_pretty(pg_database_size(current_database())) AS size,
      (SELECT count(*) FROM ai_runs WHERE created_at > now() - interval '7 days')::text AS runs7,
      (SELECT count(*) FROM ai_runs WHERE ok AND created_at > now() - interval '7 days')::text AS runs7ok,
      (SELECT count(*) FROM buy_batches WHERE created_at > now() - interval '30 days')::text AS buys30
  `, 6_000);
  return [
    { label: 'Users', value: r!.users },
    { label: 'Active users (30d)', value: r!.sessions30 },
    { label: 'Database size', value: r!.size },
    { label: '0G calls (7d)', value: `${r!.runs7} (${r!.runs7ok} ok)` },
    { label: 'Buys (30d)', value: r!.buys30 },
  ];
}

async function neonUsage(): Promise<{ label: string; value: string }[] | null> {
  const key = process.env.NEON_API_KEY, id = process.env.NEON_PROJECT_ID;
  if (!key || !id) return null;
  const res = await fetch(`https://console.neon.tech/api/v2/projects/${id}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } });
  if (!res.ok) return [{ label: 'Neon API', value: `HTTP ${res.status}` }];
  const p = ((await res.json()) as { project?: { compute_time_seconds?: number; active_time_seconds?: number; quota_reset_at?: string; synthetic_storage_size?: number } }).project ?? {};
  return [
    { label: 'Compute this period', value: `${((p.compute_time_seconds ?? 0) / 3600).toFixed(1)} CU-h of 100 (free)` },
    { label: 'Awake this period', value: `${((p.active_time_seconds ?? 0) / 3600).toFixed(1)} h` },
    ...(p.quota_reset_at ? [{ label: 'Quota resets', value: p.quota_reset_at.slice(0, 10) }] : []),
  ];
}

async function latestMainCommit(): Promise<string | null> {
  const res = await fetch('https://api.github.com/repos/t-phoenix/Ownback/commits/main', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ownback-admin' } });
  return res.ok ? (((await res.json()) as { sha?: string }).sha ?? '').slice(0, 7) || null : null;
}

const settle = async <T>(p: Promise<T>, ms = 6_000): Promise<T | null> => {
  try { return await withTimeout(p, ms); } catch { return null; }
};

let cardsHit: { at: number; v: Card[] } | null = null;
/** All cards, cached 30 s so moving around the desk doesn't re-probe 18 services; `fresh` skips the cache. */
export async function adminCards(fresh = false): Promise<Card[]> {
  if (!fresh && cardsHit && Date.now() - cardsHit.at < 30_000) return cardsHit.v;
  const v = await buildCards();
  cardsHit = { at: Date.now(), v };
  return v;
}

async function buildCards(): Promise<Card[]> {
  const mail = emails();
  const relayAddr = process.env.RELAY_SOL_ADDRESS;
  const keeper = process.env.KEEPER_ADDRESS as `0x${string}` | undefined;
  const feeAcct = process.env.OWNBACK_FEE_ACCOUNT;
  const arkivWriter = process.env.ARKIV_WRITER_ADDRESS;
  const neonId = process.env.NEON_PROJECT_ID;

  const [db, privy, og, gas, jup, iris, solana, arc] = await Promise.all([
    probes.db(), probes.privy(), probes.og(), probes.gas(), probes.jupiter(), probes.iris(), probes.solana(), probes.arc(),
  ]);
  const [metrics, neon, relay, keeperWei, feeBal, head, xstocks, kamino, frontend] = await Promise.all([
    db.ok ? settle(dbMetrics()) : Promise.resolve(null),
    settle(neonUsage()),
    settle(relayStatus()),
    keeper ? settle(arcPublic().getBalance({ address: keeper })) : Promise.resolve(null),
    feeAcct ? settle(solRpc().getTokenAccountBalance(new PublicKey(feeAcct)).then((b) => BigInt(b.value.amount))) : Promise.resolve(null),
    settle(latestMainCommit()),
    probe(httpOk('https://xstocks.com/')),
    probe(httpOk(`${KAMINO_API}/kamino-market/${KAMINO_XSTOCKS_MARKET}/reserves/metrics?env=mainnet-beta`)),
    probe(httpOk('https://app.ownback.tech/')),
  ]);
  const m = (label: string) => metrics?.find((x) => x.label === label);
  const deployed = (process.env.RENDER_GIT_COMMIT ?? 'dev').slice(0, 7);

  const cards: Card[] = [
    {
      id: 'vercel', name: 'Vercel', group: 'Hosting', tier: 'required',
      what: 'Hosts the app (app.ownback.tech) and the marketing site (www.ownback.tech); proxies /api to Render.',
      status: st(frontend), metrics: [{ label: 'app.ownback.tech', value: frontend.ok ? 'reachable' : 'not reachable' }],
      links: [{ label: 'Vercel dashboard', url: 'https://vercel.com/dashboard' }, { label: 'Usage', url: 'https://vercel.com/dashboard/usage' }],
      access: 'Deploy status and usage need a Vercel access token (VERCEL_TOKEN, read-only). Not wired yet.',
    },
    {
      id: 'render', name: 'Render', group: 'Hosting', tier: 'required',
      what: 'Runs the backend API and its background workers.',
      status: head && head !== deployed ? 'warn' : 'up',
      note: head && head !== deployed ? `Live ${deployed}, main is ${head}. Only pushes that touch backend/ redeploy, so a gap after site-only commits is normal.` : undefined,
      metrics: [{ label: 'Live commit', value: deployed }, { label: 'Latest main', value: head ?? 'unknown' }],
      links: [{ label: 'Render dashboard', url: 'https://dashboard.render.com' }, { label: 'Deploy workflow', url: 'https://github.com/t-phoenix/Ownback/actions/workflows/deploy-backend.yml' }],
      access: process.env.RENDER_DEPLOY_HOOK ? undefined : 'Set RENDER_DEPLOY_HOOK in Render env to deploy from here.',
    },
    {
      id: 'neon', name: 'Neon Postgres', group: 'Data', tier: 'required',
      what: 'The database: users, sessions, purchases, jars, buys.',
      status: st(db), note: db.ok ? undefined : db.note,
      metrics: [...(neon ?? []), ...(m('Database size') ? [m('Database size')!] : [])],
      links: [{ label: 'Neon console', url: neonId ? `https://console.neon.tech/app/projects/${neonId}` : 'https://console.neon.tech' }, { label: 'Billing', url: 'https://console.neon.tech/app/billing' }],
      access: neon ? undefined : 'Usage needs NEON_API_KEY (Neon → Account → API keys) and NEON_PROJECT_ID.',
    },
    {
      id: 'privy', name: 'Privy', group: 'Auth', tier: 'required',
      what: 'Google sign-in and the embedded Arc and Solana wallets.',
      status: st(privy), note: privy.ok ? undefined : privy.note,
      metrics: [m('Users'), m('Active users (30d)')].filter(Boolean) as Card['metrics'],
      links: [{ label: 'Privy dashboard', url: 'https://dashboard.privy.io' }],
    },
    {
      id: 'og', name: '0G Compute', group: 'AI', tier: 'partial',
      what: 'Private (TEE) AI models that read receipts and run the AI jury.',
      status: st(og, true), note: og.ok ? undefined : og.note,
      metrics: [m('0G calls (7d)')].filter(Boolean) as Card['metrics'],
      links: [{ label: '0G router providers', url: 'https://router-api.0g.ai/v1/providers' }, { label: '0G', url: 'https://0g.ai' }],
      access: 'The 0G API key balance has no read endpoint we use; top it up in the 0G account it was created in.',
    },
    {
      id: 'gas', name: 'Gas funding (Solana relay)', group: 'Gas and money', tier: 'partial',
      what: 'Pays SOL network fees and new token-account rent for every buy and sell.',
      status: st(gas, true), note: gas.ok ? undefined : gas.note,
      metrics: relay ? [{ label: 'Balance', value: sol(BigInt(relay.balanceLamports)) }, { label: 'Minimum', value: sol(BigInt(relay.minLamports)) }] : [],
      ...(relayAddr || relay ? { fund: { chain: 'Solana', token: 'SOL', address: relay?.address ?? relayAddr!, uri: `solana:${relay?.address ?? relayAddr}?amount=0.1&label=Ownback%20gas%20relay` } } : {}),
      links: relay ? [{ label: 'Solscan', url: solscan(relay.address) }] : [],
    },
    {
      id: 'keeper', name: 'Arc keeper', group: 'Gas and money', tier: 'partial',
      what: 'Mints "Move to Arc" withdrawals on Arc. Gas on Arc is paid in USDC.',
      status: keeperWei === null ? 'unknown' : keeperWei < 500_000_000_000_000_000n ? 'warn' : 'up',
      note: keeperWei !== null && keeperWei < 500_000_000_000_000_000n ? 'Under $0.50 of gas.' : undefined,
      metrics: keeperWei !== null ? [{ label: 'Gas balance', value: usd6(keeperWei / 1_000_000_000_000n) }] : [],
      ...(keeper ? { fund: { chain: 'Arc', token: 'USDC', address: keeper, uri: `ethereum:${keeper}@5042` } } : {}),
      links: keeper ? [{ label: 'Arc explorer', url: arcscan(keeper) }] : [],
    },
    {
      id: 'fees', name: 'Ownback fee account', group: 'Gas and money', tier: 'info',
      what: 'Where the Ownback buy fee lands (Solana USDC).',
      status: feeAcct ? (feeBal === null ? 'unknown' : 'up') : 'unknown', note: feeAcct ? undefined : 'OWNBACK_FEE_ACCOUNT not set: the fee is off.',
      metrics: feeBal !== null ? [{ label: 'Earned (balance)', value: usd6(feeBal) }] : [],
      links: feeAcct ? [{ label: 'Solscan', url: solscan(feeAcct) }] : [],
    },
    {
      id: 'jupiter', name: 'Jupiter', group: 'Trading', tier: 'partial',
      what: 'Prices, quotes and swaps for every buy and sell.',
      status: st(jup, true), metrics: [{ label: 'API', value: JUP_BASE.includes('lite') ? 'lite (keyless)' : 'keyed' }],
      links: [{ label: 'Jupiter portal', url: 'https://portal.jup.ag' }],
    },
    {
      id: 'xstocks', name: 'xStocks (Backed)', group: 'Trading', tier: 'partial',
      what: 'The tokenized shares we buy, and their metadata feed.',
      status: st(xstocks, true), metrics: [],
      links: [{ label: 'xStocks', url: 'https://xstocks.com' }],
    },
    {
      id: 'kamino', name: 'Kamino', group: 'Trading', tier: 'partial',
      what: 'Lending venue for borrowing against shares (when loans are on).',
      status: st(kamino, true), metrics: [{ label: 'Loans', value: process.env.LOANS_ENABLED === '1' ? 'on' : 'off' }],
      links: [{ label: 'Kamino', url: 'https://app.kamino.finance' }],
    },
    {
      id: 'circle', name: 'Circle (CCTP + Iris)', group: 'Chains', tier: 'partial',
      what: 'Moves USDC between Arc and Solana.',
      status: st(iris, true), metrics: [],
      links: [{ label: 'Circle console', url: 'https://console.circle.com' }],
    },
    {
      id: 'solana', name: 'Solana RPC', group: 'Chains', tier: 'partial',
      what: 'Reads balances and sends Solana transactions.',
      status: st(solana, true), metrics: [{ label: 'Provider host', value: hostOf(process.env.RPC_SOLANA) ?? 'public (api.mainnet-beta)' }],
      links: [{ label: 'Solana status', url: 'https://status.solana.com' }],
    },
    {
      id: 'arc', name: 'Arc RPC', group: 'Chains', tier: 'partial',
      what: 'Reads Arc balances and the vault; sends keeper transactions.',
      status: st(arc, true), metrics: [{ label: 'Provider host', value: hostOf(process.env.RPC_ARC) ?? 'rpc.mainnet.arc.io' }],
      links: [{ label: 'Arc explorer', url: 'https://explorer.arc.io' }, ...(process.env.VAULT_ADDRESS ? [{ label: 'Vault', url: arcscan(process.env.VAULT_ADDRESS) }] : [])],
    },
    {
      id: 'arkiv', name: 'Arkiv', group: 'Chains', tier: 'partial',
      what: 'Public registry of verified assets and buy proofs.',
      status: process.env.ARKIV_ACCESS_KEY ? 'unknown' : 'warn', note: process.env.ARKIV_ACCESS_KEY ? 'No live probe yet.' : 'ARKIV_ACCESS_KEY not set.',
      metrics: [],
      ...(arkivWriter ? { fund: { chain: 'Arkiv', token: 'ETH (gas)', address: arkivWriter, uri: `ethereum:${arkivWriter}` } } : {}),
      links: [{ label: 'Arkiv explorer', url: arkivWriter ? `https://explorer.arkiv.network/address/${arkivWriter}` : 'https://explorer.arkiv.network' }],
    },
    {
      id: 'google', name: 'Google Cloud (Gmail)', group: 'Auth', tier: 'partial',
      what: 'OAuth client for reading purchase emails from Gmail.',
      status: gmailEnabled() ? 'up' : envFlag('GMAIL_ENABLED', false) ? 'warn' : 'unknown',
      note: gmailEnabled() ? undefined : gmailMissing().length ? `Gmail is off. Missing settings: ${gmailMissing().join(', ')}.` : 'Gmail is off (GMAIL_ENABLED).', // names only, never values
      metrics: [], links: [{ label: 'Google Cloud credentials', url: 'https://console.cloud.google.com/apis/credentials' }],
    },
    {
      id: 'cloudflare', name: 'Cloudflare', group: 'Tooling', tier: 'required',
      what: 'DNS and proxy in front of ownback.tech.',
      status: st(frontend), metrics: [], links: [{ label: 'Cloudflare dashboard', url: 'https://dash.cloudflare.com' }],
    },
    {
      id: 'github', name: 'GitHub', group: 'Tooling', tier: 'info',
      what: 'Code, the backend deploy workflow and the keep-awake ping.',
      status: head ? 'up' : 'unknown', metrics: [{ label: 'Latest main', value: head ?? 'unknown' }],
      links: [{ label: 'Repository', url: 'https://github.com/t-phoenix/Ownback' }, { label: 'Actions', url: 'https://github.com/t-phoenix/Ownback/actions' }],
    },
  ];
  return cards.map((c) => (mail[c.id] ? { ...c, accountEmail: mail[c.id] } : c));
}

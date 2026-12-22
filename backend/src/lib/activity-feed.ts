/**
 * The Activity feed (copy-and-errors.md § Activity). Receipts, buys, sells, deposits and moves are read from their
 * own tables, because the event log missed some of them; `events` adds what has no table (rules, sends, loans, notices).
 */
import { getSql } from '../db/client.js';
import { formatUsd, toUsd6, type Usd6 } from '../shared/money.js';
import { EXPLORER } from '../shared/chains.js';
import { iconField, verifiedMint } from '../shared/assets.js';
import type { ActivityCategory } from '../shared/states.js';
import { assetDisplayName } from './asset-name.js';
import { venueLabel } from './markets/pools.js';

export type FeedItem = {
  id: string; kind: string; category: ActivityCategory; title: string; body: string; link: string; at: string;
  /** Signed for the wallet: + came in, − went out. */
  amountUsd6?: Usd6;
  asset?: { assetId: string; name: string; icon?: string; token?: string; qty?: string };
  txUrl?: string;
};

const FEED_MAX = 200; // shortcut: newest 200 only; add a cursor when someone has more

const chainName = (c: unknown) => (c === 'arc' ? 'Arc' : c === 'solana' ? 'Solana' : typeof c === 'string' ? c.charAt(0).toUpperCase() + c.slice(1) : '');
const trimQty = (q: string | null | undefined) => (q ? (q.includes('.') ? q.replace(/\.?0+$/, '') : q) : undefined);
const digits = (v: unknown): bigint | null => (typeof v === 'string' && /^-?\d+$/.test(v) ? BigInt(v) : null);

export function feedAsset(assetId: string, qty?: string | null): NonNullable<FeedItem['asset']> {
  const token = verifiedMint(assetId, 'solana')?.symbol;
  const q = trimQty(qty);
  return { assetId, name: assetDisplayName(assetId), ...iconField(assetId), ...(token ? { token } : {}), ...(q ? { qty: q } : {}) };
}

const holding = (assetId: string) => `/holdings/${encodeURIComponent(assetId)}`;

export type RuleChange = { field: 'rateBps' | 'readyMinUsd6' | 'maxFeeBps' | 'fallbackAsset' | 'split'; from: string; to: string };
const RULE: Record<RuleChange['field'], { label: string; show: (v: string) => string }> = {
  rateBps: { label: 'Purchase rate', show: (v) => `${Number(v) / 100}%` },
  readyMinUsd6: { label: 'Jar capacity', show: (v) => formatUsd(v) },
  maxFeeBps: { label: 'Max fees', show: (v) => `${Number(v) / 100}%` },
  fallbackAsset: { label: 'Fallback', show: assetDisplayName },
  split: { label: 'Split', show: (v) => v },
};

/** copy-and-errors.md § Activity titles (D49). `usd6` is signed: + borrowed, − repaid. */
function loanTitle(kind: string, usd6: bigint, asset: string): string {
  const amt = formatUsd(String(usd6 < 0n ? -usd6 : usd6));
  switch (kind) {
    case 'loan_opened': return usd6 > 0n ? `Borrowed ${amt} against ${asset}` : 'Loan opened';
    case 'loan_borrowed': return `Borrowed ${amt} more`;
    case 'loan_repaid': return `Repaid ${amt}`;
    case 'loan_collateral_added': return `Added ${asset} to your loan`;
    case 'loan_collateral_withdrawn': return `Took ${asset} back from your loan`;
    default: return 'Loan closed';
  }
}

const NOTICE: Record<string, string> = {
  buy_reminder: 'Jars are waiting for your OK', jar_ready: 'Jar ready', fallback_used: 'Not listed, used your fallback', fees_high: 'Fees are high right now',
  approval_expired: 'Buy approval expired', gmail_found: 'New invoices in Gmail', gmail_revoked: 'Gmail disconnected', rest_ready: 'More of a purchase is ready to save',
  buy_returned: 'Back in its jar', buy_paused: 'Buy paused', buy_partial: 'Partly bought', needs_review: 'Needs your review', receipt_matched: 'Receipt matched',
  limit_warning: '80% of monthly limit used', limit_reached: 'Monthly limit reached', solana_recipient_changing: 'Your Solana withdraw address is changing',
};

const pts = (v: unknown) => `${Number(v ?? 0).toLocaleString('en-US')} points`;
const REJECTED: Record<string, string> = { returned: 'Your points are back', sold_early: 'Sold before the time was up', not_reached: 'The minimum was not reached in 30 days' };
/** copy-and-errors.md § Rewards. */
function rewardText(kind: string, p: Record<string, unknown>): { title: string; body: string } {
  const name = typeof p.title === 'string' ? p.title : 'Reward';
  const usd = digits(p.usd6);
  switch (kind) {
    case 'reward_earned': return { title: `Earned ${pts(p.points)}`, body: name };
    case 'reward_hold_low': return p.sold ? { title: `${name} is paused`, body: `You hold less than you bought. Buy it back within ${p.graceHours} hours to keep it.` }
      : { title: `Top up to keep "${name}"`, body: `${digits(p.addUsd6) ? `Add ${formatUsd(digits(p.addUsd6)!)}` : 'Add funds'} within ${p.graceHours} hours. Your progress is paused, not lost.` };
    case 'reward_hold_reset': return { title: `"${name}" starts over`, body: 'Your balance stayed under the minimum. It starts again when you top up.' };
    case 'reward_ready': return { title: 'Your USDC is ready to claim', body: usd != null ? formatUsd(usd) : '' };
    case 'reward_paid': return { title: 'Rewards claimed', body: 'USDC on Arc' };
    default: return { title: `${name} wasn't approved`, body: REJECTED[String(p.reason)] ?? 'Open Rewards for details' };
  }
}

/** One `events` row → a feed item. Pure. */
export function eventItem(r: { id: string; kind: string; payload: Record<string, unknown> | null; link: string | null; created_at: Date }): FeedItem {
  const p = r.payload ?? {};
  const base = { id: r.id, kind: r.kind, link: r.link ?? '/', at: r.created_at.toISOString() };
  const assetId = typeof p.assetId === 'string' ? p.assetId : null;
  if (r.kind === 'rules_changed') {
    const changes = Array.isArray(p.changes) ? (p.changes as RuleChange[]).filter((x) => RULE[x.field]) : [];
    return { ...base, category: 'rules', title: 'Rules changed', link: '/settings', body: changes.map((x) => `${RULE[x.field].label} ${RULE[x.field].show(x.from)} → ${RULE[x.field].show(x.to)}`).join(' · ') };
  }
  if (r.kind === 'withdraw_sent') {
    const usd = digits(p.amountUsd6);
    const token = typeof p.token === 'string' ? p.token : 'USDC';
    const qty = typeof p.qty === 'string' ? p.qty : null;
    const asset = assetId ? feedAsset(assetId, qty) : token === 'SOL' ? { assetId: 'sol', name: 'SOL', token, ...(qty ? { qty } : {}) } : undefined;
    const tx = typeof p.tx === 'string' ? p.tx : null;
    return { ...base, category: 'send', title: `Sent ${asset?.name ?? token}`, body: `${chainName(p.chain)} network`, link: assetId ? holding(assetId) : '/holdings',
      ...(usd != null ? { amountUsd6: String(usd > 0n ? -usd : usd) } : {}), ...(asset ? { asset } : {}), ...(tx ? { txUrl: p.chain === 'arc' ? EXPLORER.arcTx(tx) : EXPLORER.solTx(tx) } : {}) };
  }
  if (r.kind.startsWith('loan_')) {
    const usd = digits(p.usd6) ?? 0n;
    return { ...base, category: 'loan', title: loanTitle(r.kind, usd, assetId ? `${assetDisplayName(assetId)}${Number(p.more) > 0 ? ` and ${Number(p.more)} more` : ''}` : 'your stock'), body: assetId ? assetDisplayName(assetId) : '',
      ...(usd !== 0n ? { amountUsd6: String(usd) } : {}), ...(assetId ? { asset: feedAsset(assetId) } : {}), ...(typeof p.tx === 'string' ? { txUrl: EXPLORER.solTx(p.tx) } : {}) };
  }
  if (r.kind.startsWith('reward_')) {
    const usd = r.kind === 'reward_paid' ? digits(p.usd6) : null;
    return { ...base, category: 'reward', ...rewardText(r.kind, p), ...(usd != null ? { amountUsd6: String(usd) } : {}), ...(typeof p.tx === 'string' ? { txUrl: EXPLORER.arcTx(p.tx) } : {}) };
  }
  // `/purchases/:id` links were written by an old job; the screen is /add/:id.
  return { ...base, category: 'notice', title: NOTICE[r.kind] ?? 'Update', body: '', link: base.link.replace(/^\/purchases\//, '/add/') };
}

/** Newest first; ties keep a stable order so a refresh never shuffles rows. */
export const newestFirst = (items: FeedItem[]) => [...items].sort((a, b) => (a.at === b.at ? a.id.localeCompare(b.id) : a.at < b.at ? 1 : -1)).slice(0, FEED_MAX);

export async function activityFeed(userId: string): Promise<FeedItem[]> {
  const sql = getSql();
  const [events, receipts, buys, sells, deposits, moves] = await Promise.all([
    sql<{ id: string; kind: string; payload: Record<string, unknown>; link: string | null; created_at: Date }[]>`
      SELECT id, kind, payload, link, created_at FROM events
      WHERE user_id = ${userId}::uuid AND kind NOT IN ('buy_done', 'sell_done', 'deposit_added')
      ORDER BY created_at DESC LIMIT ${FEED_MAX}`,
    sql<{ id: string; shop: string | null; item: string | null; amount: string | null; invest: string | null; status: string; created_at: Date }[]>`
      SELECT id, shop, items->0->>'name' AS item, amount_usd6::text AS amount, invest_usd6::text AS invest, status, created_at FROM purchases
      WHERE user_id = ${userId}::uuid AND status IN ('saved', 'ready', 'needs_review', 'needs_details', 'not_listed')
      ORDER BY created_at DESC LIMIT ${FEED_MAX}`,
    sql<{ id: string; batch_id: string; asset_id: string; qty: string | null; spent: string | null; venue: string | null; venue_tx: string | null; trigger: string; at: Date | null }[]>`
      SELECT e.id, e.batch_id, e.asset_id, e.qty::text AS qty, e.spent_usd6::text AS spent, e.venue, e.venue_tx, b.trigger, COALESCE(b.finished_at, b.started_at) AS at
      FROM buy_entries e JOIN buy_batches b ON b.id = e.batch_id
      WHERE e.user_id = ${userId}::uuid AND e.status = 'bought'
      ORDER BY at DESC NULLS LAST LIMIT ${FEED_MAX}`,
    sql<{ id: string; asset_id: string; qty: string; received: string | null; venue: string | null; venue_tx: string | null; at: Date }[]>`
      SELECT id, asset_id, qty, received_usd6::text AS received, venue, venue_tx, COALESCE(finished_at, created_at) AS at FROM sells
      WHERE user_id = ${userId}::uuid AND status = 'done' ORDER BY at DESC LIMIT ${FEED_MAX}`,
    sql<{ id: string; chain: string; amount: string; tx_hash: string; at: Date }[]>`
      SELECT id, chain, amount_usd6::text AS amount, tx_hash, COALESCE(added_at, seen_at) AS at FROM deposits
      WHERE user_id = ${userId}::uuid AND status = 'added' ORDER BY at DESC LIMIT ${FEED_MAX}`,
    // Only moves the user really signed: 'sending'/'signing' rows were never sent.
    sql<{ id: string; amount: string; status: string; sol_tx: string; created_at: Date }[]>`
      SELECT id, amount_usd6::text AS amount, status, sol_tx, created_at FROM withdrawals
      WHERE user_id = ${userId}::uuid AND sol_tx IS NOT NULL ORDER BY created_at DESC LIMIT ${FEED_MAX}`,
  ]);
  const via = (v: string | null) => { const l = venueLabel(v); return l ? ` · ${l}` : ''; };
  return newestFirst([
    ...events.map(eventItem),
    ...receipts.map((r): FeedItem => {
      const shop = /^receipts?$/i.test(r.shop?.trim() ?? '') ? null : r.shop; // unread shops come back as "Receipt"
      const what = r.item || shop || 'Purchase';
      const saved = r.status === 'saved';
      return { id: r.id, kind: saved ? 'receipt_added' : 'receipt_waiting', category: 'receipt', title: what, link: `/add/${r.id}`, at: r.created_at.toISOString(),
        body: [shop && shop !== what ? shop : null, saved ? (r.invest ? `${formatUsd(r.invest)} set aside` : 'Receipt added') : 'Waiting for your OK'].filter(Boolean).join(' · '),
        ...(r.amount ? { amountUsd6: toUsd6(BigInt(r.amount)) } : {}) };
    }),
    ...buys.filter((b) => b.at).map((b): FeedItem => {
      const asset = feedAsset(b.asset_id, b.qty);
      return { id: b.id, kind: 'buy_done', category: 'buy', title: `Bought ${asset.name}`, body: `${b.trigger === 'market' ? 'Markets' : 'From your jar'}${via(b.venue)}`, link: `/buy/${b.batch_id}`, at: b.at!.toISOString(),
        amountUsd6: String(-BigInt(b.spent ?? '0')), asset, ...(b.venue_tx ? { txUrl: EXPLORER.solTx(b.venue_tx) } : {}) };
    }),
    ...sells.map((s): FeedItem => {
      const asset = feedAsset(s.asset_id, s.qty);
      return { id: s.id, kind: 'sell_done', category: 'sell', title: `Sold ${asset.name}`, body: `For USDC on Solana${via(s.venue)}`, link: `/sell/${s.id}`, at: s.at.toISOString(),
        amountUsd6: toUsd6(BigInt(s.received ?? '0')), asset, ...(s.venue_tx ? { txUrl: EXPLORER.solTx(s.venue_tx) } : {}) };
    }),
    ...deposits.map((d): FeedItem => ({ id: d.id, kind: 'deposit_added', category: 'funds', title: 'Funds added', body: `USDC on ${chainName(d.chain)}`, link: '/holdings', at: d.at.toISOString(), amountUsd6: toUsd6(BigInt(d.amount)),
      txUrl: d.chain === 'solana' ? EXPLORER.solTx(d.tx_hash) : d.chain === 'arc' ? EXPLORER.arcTx(d.tx_hash) : undefined })),
    ...moves.map((m): FeedItem => ({ id: m.id, kind: 'move_to_arc', category: 'move', title: 'Moved USDC to Arc', body: m.status === 'sent' ? 'Solana → Arc' : 'Solana → Arc · on its way', link: '/holdings', at: m.created_at.toISOString(),
      amountUsd6: toUsd6(BigInt(m.amount)), txUrl: EXPLORER.solTx(m.sol_tx) })),
  ]);
}

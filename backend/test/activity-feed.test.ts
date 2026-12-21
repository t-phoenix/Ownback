import { describe, expect, it } from 'vitest';
import { encodeAbiParameters, encodeEventTopics, parseAbi } from 'viem';
import { eventItem, newestFirst, type FeedItem } from '../src/lib/activity-feed.js';
import { sentInLogs } from '../src/lib/wallet-send.js';
import { USDC } from '../src/shared/chains.js';

const row = (kind: string, payload: Record<string, unknown> = {}, link: string | null = '/x') => ({ id: 'e1', kind, payload, link, created_at: new Date('2026-12-20T10:00:00Z') });

describe('activity feed', () => {
  it('says what changed in the rules', () => {
    const i = eventItem(row('rules_changed', { changes: [{ field: 'rateBps', from: '500', to: '700' }, { field: 'fallbackAsset', from: 'idx:sp500', to: 'mat:gold' }, { field: 'readyMinUsd6', from: '5000000', to: '10000000' }] }));
    expect(i.category).toBe('rules');
    expect(i.body).toMatch(/^Purchase rate 5% → 7% · Fallback .+ → Gold.* · Jar capacity \$5\.00 → \$10\.00$/);
    expect(eventItem(row('rules_changed', {})).body).toBe(''); // events from before changes were stored
  });

  it('a send is money out, with its token and the right explorer', () => {
    const arc = eventItem(row('withdraw_sent', { chain: 'arc', token: 'USDC', qty: '2.5', amountUsd6: '2500000', tx: '0xabc' }));
    expect(arc).toMatchObject({ category: 'send', title: 'Sent USDC', amountUsd6: '-2500000', body: 'Arc network' });
    expect(arc.txUrl).toContain('explorer.arc.io/tx/0xabc');
    const sol = eventItem(row('withdraw_sent', { chain: 'solana', token: 'AAPLx', qty: '0.0100', assetId: 'co:apple', tx: 'sig' }));
    expect(sol.asset).toMatchObject({ assetId: 'co:apple', token: 'AAPLx', qty: '0.01' });
    expect(sol.txUrl).toContain('solscan.io/tx/sig');
    expect(sol.amountUsd6).toBeUndefined(); // no price then: no made-up dollar value
  });

  it('never shows a raw kind, and repairs old purchase links', () => {
    expect(eventItem(row('something_new')).title).toBe('Update');
    expect(eventItem(row('rest_ready', {}, '/purchases/abc')).link).toBe('/add/abc');
  });

  it('newest first across sources', () => {
    const at = (id: string, t: string) => ({ id, at: t }) as FeedItem;
    expect(newestFirst([at('a', '2026-11-07T00:00:00.000Z'), at('b', '2026-12-20T00:00:00.000Z'), at('c', '2026-12-01T00:00:00.000Z')]).map((x) => x.id)).toEqual(['b', 'c', 'a']);
  });
});

describe('Arc send receipt', () => {
  const abi = parseAbi(['event Transfer(address indexed from, address indexed to, uint256 value)']);
  const me = `0x${'1'.repeat(40)}` as const, other = `0x${'2'.repeat(40)}` as const;
  const log = (address: string, from: `0x${string}`, to: `0x${string}`, v: bigint) =>
    ({ address, topics: encodeEventTopics({ abi, eventName: 'Transfer', args: { from, to } }) as `0x${string}`[], data: encodeAbiParameters([{ type: 'uint256' }], [v]) });
  it("counts only USDC leaving the user's own wallet", () => {
    expect(sentInLogs([log(USDC.arc.value, me, other, 5n), log(USDC.arc.value, other, me, 9n), log(other, me, other, 7n)], me)).toBe(5n);
    expect(sentInLogs([], me)).toBe(0n);
  });
});

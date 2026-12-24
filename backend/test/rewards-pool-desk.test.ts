/** Admin → Rewards → Pool over HTTP: what it shows, which calls it hands out, and to whom. */
import { createHash } from 'node:crypto';
import { decodeFunctionData, encodeFunctionData, erc20Abi, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getSql } from '../src/db/client.js';
import { setDeskChain, type DeskChain } from '../src/lib/rewards/admin-pool.js';
import { memoryPool, POOL_ABI, setPool, type PoolInfo } from '../src/lib/rewards/pool.js';
import { USDC } from '../src/shared/chains.js';
import { testDb } from './helpers/db.js';

const env = { ...process.env };
const didOf = (t: string) => `did:privy:mock_${createHash('sha256').update(t).digest('hex').slice(0, 24)}`;
const wallet = `0x${createHash('sha256').update(`${didOf('boss')}evm`).digest('hex').slice(0, 40)}`;
const POOL = `0x${'ab'.repeat(20)}`, FRIEND = `0x${'cd'.repeat(20)}`, EURO = `0x${'ef'.repeat(20)}`;
const secret = generatePrivateKey(), key = privateKeyToAccount(secret).address;
let stop: () => Promise<void>, app: ReturnType<typeof createApp>;
let chain: DeskChain, info: Partial<PoolInfo>, txs: Record<string, Awaited<ReturnType<DeskChain['tx']>>>;

beforeAll(async () => {
  for (const k of ['PRIVY_APP_ID', 'NEXT_PUBLIC_PRIVY_APP_ID', 'PRIVY_APP_SECRET', 'ALERT_WEBHOOK_URL']) delete process.env[k];
  Object.assign(process.env, { MOCK_CHAIN: '1', REWARDS_ENABLED: '1', SESSION_SECRET: 'test', ADMIN_USER_IDS: `${didOf('boss')},${didOf('helper')}`, REWARDS_SIGNER_KEY: secret });
  stop = (await testDb()).stop;
  app = createApp();
}, 60_000);
afterAll(async () => { setPool(undefined); setDeskChain(null); await stop(); process.env = env; });
beforeEach(() => {
  txs = {};
  info = { address: POOL, owner: wallet, payer: key };
  const m = memoryPool(30_000_000n);
  setPool({ ...m, info: async () => ({ ...(await m.info()), ...info }) });
  setDeskChain(chain = {
    usdc: async (a) => (a === key ? 40_000n : 20_000_000n), gasPrice: async () => 25_000_000_000n, reserve: async () => 12_000n, tryCall: async () => null, tx: async (h) => txs[h] ?? null,
    tokens: async (a) => (a === POOL ? [{ address: EURO, symbol: 'EURC', decimals: 6, raw: '7000000', qty: '7' }] : []),
  });
});
async function call(method: string, path: string, body?: unknown, admin = 'boss') {
  const r = await app.request(`/api/admin/rewards${path}`, { method, headers: { 'content-type': 'application/json', 'x-privy-token': admin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json() as any };
}
const act = (b: object, admin?: string) => call('POST', '/pool/action', b, admin);

describe('pool page', () => {
  it('shows the wallets, the limits, the gas left in payouts, and other tokens', async () => {
    const { body } = await call('GET', '/pool');
    expect(body.wallet).toMatchObject({ address: wallet, isOwner: true });
    // 25 gwei × 170,000 gas = $0.00425 a payout; $0.04 pays for nine.
    expect(body.key).toMatchObject({ address: key, gasUsd6: '40000', perPayoutUsd6: '4250', payoutsLeft: 9, low: false });
    expect(body.pool).toMatchObject({ address: POOL, owner: wallet, balanceUsd6: '30000000', maxPerDayUsd6: '100000000', tokens: [{ symbol: 'EURC', qty: '7' }] });
    expect(JSON.stringify(body)).not.toContain(secret.slice(2));
  });
  it('before the contract exists it says what is missing and still shows both addresses', async () => {
    setPool(null);
    const { body } = await call('GET', '/pool');
    expect(body).toMatchObject({ pool: null, missing: ['REWARDS_POOL_ADDRESS'], wallet: { address: wallet, isOwner: false }, key: { address: key } });
    expect((await act({ do: 'fund', amountUsd6: '1000000' })).status).toBe(400);
  });
  it('says it could not look, instead of "no other tokens"', async () => {
    chain.tokens = async () => null;
    expect((await call('GET', '/pool')).body.pool.tokens).toBeNull();
  });
});

describe('calls for the admin to sign', () => {
  const only = (r: { body: any }) => r.body.action.calls[0] as { to: string; data: Hex; value: string };
  it('funds the pool and the key with plain USDC transfers, within the balance and the key cap', async () => {
    const f = only(await act({ do: 'fund', amountUsd6: '5000000' }));
    expect(f).toMatchObject({ to: USDC.arc.value, value: '0' });
    const d = decodeFunctionData({ abi: erc20Abi, data: f.data });
    expect([d.functionName, String(d.args![0]).toLowerCase(), d.args![1]]).toEqual(['transfer', POOL, 5_000_000n]);
    expect((await act({ do: 'fund', amountUsd6: '20000000' })).body.error.code).toBe('INSUFFICIENT_FREE'); // leaves nothing for gas
    expect((await act({ do: 'gas', amountUsd6: '1000000' })).status).toBe(200);
    expect((await act({ do: 'gas', amountUsd6: '5000000' })).body.error.code).toBe('VALIDATION');
  });
  it('withdraws USDC or any other token, only to a wallet someone controls', async () => {
    const usdc = decodeFunctionData({ abi: POOL_ABI, data: only(await act({ do: 'withdraw', amountRaw: '30000000', to: wallet })).data });
    expect([usdc.functionName, usdc.args![0], usdc.args![2]]).toEqual(['withdraw', USDC.arc.value, 30_000_000n]);
    const other = decodeFunctionData({ abi: POOL_ABI, data: only(await act({ do: 'withdraw', token: EURO, amountRaw: '7000000', to: FRIEND })).data });
    expect(other.args!.slice(0, 2).map((x) => String(x).toLowerCase())).toEqual([EURO, FRIEND]);
    for (const to of [POOL, key, `0x${'0'.repeat(40)}`, 'nonsense']) expect((await act({ do: 'withdraw', amountRaw: '1', to })).status, to).toBe(400);
  });
  it('hands owner calls to the owner only; anyone on the desk may add money', async () => {
    for (const b of [{ do: 'withdraw', amountRaw: '1', to: FRIEND }, { do: 'pause' }, { do: 'unpause' }, { do: 'useKey' }, { do: 'limits', perPaymentUsd6: '1000000', perDayUsd6: '1000000' }]) expect((await act(b, 'helper')).status, b.do).toBe(400);
    expect((await act({ do: 'fund', amountUsd6: '1000000' }, 'helper')).status).toBe(200);
  });
  it('refuses wrong limits, and anything Arc would refuse', async () => {
    expect((await act({ do: 'limits', perPaymentUsd6: '2000000', perDayUsd6: '1000000' })).status).toBe(400);
    expect((await act({ do: 'limits', perPaymentUsd6: '1000001', perDayUsd6: '9000000' })).status).toBe(400);
    chain.tryCall = async () => 'ERC20: transfer amount exceeds balance';
    expect((await act({ do: 'withdraw', amountRaw: '99', to: wallet })).body.error.details.issues[0].message).toContain('exceeds balance');
  });
});

describe('after signing', () => {
  const h = (n: number) => `0x${String(n).repeat(64)}`;
  it('logs what the transaction did, once, and nothing it did not do', async () => {
    const data = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [POOL as Hex, 5_000_000n] });
    txs = {
      [h(1)]: { from: wallet, to: USDC.arc.value, input: data, ok: true },
      [h(2)]: { from: FRIEND, to: USDC.arc.value, input: data, ok: true },
      [h(3)]: { from: wallet, to: POOL, input: encodeFunctionData({ abi: POOL_ABI, functionName: 'pause' }), ok: false },
      [h(4)]: { from: wallet, to: USDC.arc.value, input: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [FRIEND as Hex, 1n] }), ok: true },
    };
    const sent = async (n: number) => (await call('POST', '/pool/sent', { txHash: h(n) })).status;
    expect([await sent(1), await sent(1), await sent(2), await sent(3), await sent(4), await sent(5)]).toEqual([200, 200, 400, 409, 400, 409]);
    expect(await getSql()`SELECT action, detail->>'usd6' AS usd6 FROM reward_admin_log WHERE action LIKE 'pool_%'`).toEqual([{ action: 'pool_fund', usd6: '5000000' }]);
  });
  it('redeeming can’t open while the payout key has no gas', async () => {
    info.signerGas = 9_999n;
    expect((await call('PUT', '/settings', { redeemOpen: true })).body.error).toMatchObject({ code: 'REDEEM_CLOSED', details: { reason: 'no_gas' } });
    info.signerGas = 10_000n;
    expect((await call('PUT', '/settings', { redeemOpen: true })).status).toBe(200);
  });
});

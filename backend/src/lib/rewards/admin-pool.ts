/** Admin → Rewards → Pool (docs/20 § Pool page): what the pool holds, and the calls the admin's own wallet signs. The server never signs these. */
import { decodeFunctionData, encodeFunctionData, erc20Abi, formatUnits, type Hex } from 'viem';
import { z } from 'zod';
import { USDC } from '../../shared/chains.js';
import { ApiError } from '../../shared/errors.js';
import { formatUsd } from '../../shared/money.js';
import { arcPublic, arcUsdcBalance } from '../buy-pipeline.js';
import { arcReserveUsd6, arcTransferCall, evmRecipient, type ArcCall } from '../wallet-send.js';
import { PAY_GAS, POOL_ABI, signerAddress } from './pool.js';
import { MIN_KEY_GAS_USD6, poolInfo, promised } from './redeem.js';

export type HeldToken = { address: string; symbol: string; decimals: number; raw: string; qty: string };
type Tx = { from: string; to: string | null; input: Hex; ok: boolean };
export interface DeskChain {
  usdc(address: string): Promise<bigint>;
  gasPrice(): Promise<bigint>;
  /** USDC to leave in the admin's wallet for one call's gas. */
  reserve(): Promise<bigint>;
  /** Every other token an address holds, or null when this RPC can't list them. */
  tokens(address: string): Promise<HeldToken[] | null>;
  /** Runs the call without sending it. Returns why it would fail, or null. */
  tryCall(from: string, call: ArcCall): Promise<string | null>;
  tx(hash: string): Promise<Tx | null>;
}

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const MAX_TOKENS = 25;
const arc: DeskChain = {
  usdc: arcUsdcBalance,
  gasPrice: () => arcPublic().getGasPrice(),
  reserve: () => arcReserveUsd6(1),
  async tokens(address) {
    const rpc = arcPublic();
    try {
      const got = (await rpc.request({ method: 'alchemy_getTokenBalances' as never, params: [address, 'erc20'] as never })) as { tokenBalances: { contractAddress: Hex; tokenBalance: Hex | null }[] };
      const held = got.tokenBalances.filter((t) => t.tokenBalance && BigInt(t.tokenBalance) > 0n && !same(t.contractAddress, USDC.arc.value)).slice(0, MAX_TOKENS);
      return await Promise.all(held.map(async (t) => {
        const read = (functionName: 'symbol' | 'decimals') => rpc.readContract({ address: t.contractAddress, abi: erc20Abi, functionName }).catch(() => null);
        const [symbol, dec] = await Promise.all([read('symbol'), read('decimals')]);
        const raw = BigInt(t.tokenBalance!), decimals = typeof dec === 'number' ? dec : 0;
        // The token names itself, so its text is untrusted: plain characters only, and short.
        return { address: t.contractAddress, symbol: String(symbol ?? '').replace(/[^\w.$-]/g, '').slice(0, 12) || 'Unknown', decimals, raw: raw.toString(), qty: formatUnits(raw, decimals) };
      }));
    } catch { return null; }
  },
  tryCall: (from, c) => arcPublic().call({ account: from as Hex, to: c.to as Hex, data: c.data }).then(() => null, (e: { shortMessage?: string; message: string }) => (e.shortMessage ?? e.message).split('\n')[0]!.slice(0, 160)),
  async tx(hash) {
    const [t, r] = await Promise.all([arcPublic().getTransaction({ hash: hash as Hex }), arcPublic().getTransactionReceipt({ hash: hash as Hex })]).catch(() => [null, null]);
    return t && r ? { from: t.from, to: t.to, input: t.input, ok: r.status === 'success' } : null;
  },
};
let chain = arc;
/** Test seam. */
export function setDeskChain(c: DeskChain | null) { chain = c ?? arc; }

const weiToUsd6 = (wei: bigint) => (wei + 10n ** 12n - 1n) / 10n ** 12n; // Arc gas is USDC with 18 decimals; round up

export async function poolDesk(wallet: string | null) {
  const key = signerAddress();
  const p = await poolInfo(true).catch(() => { throw new ApiError('UPSTREAM', { reason: 'arc' }); });
  const [mine, reserve, keyGas, price, inPool, atKey, owed] = await Promise.all([
    wallet ? chain.usdc(wallet).catch(() => null) : null, chain.reserve(), key ? chain.usdc(key).catch(() => null) : null, chain.gasPrice().catch(() => null),
    p ? chain.tokens(p.address) : [], key ? chain.tokens(key) : [], promised(),
  ]);
  const perPayout = price === null ? null : weiToUsd6(price * PAY_GAS);
  return {
    missing: ['REWARDS_SIGNER_KEY', 'REWARDS_POOL_ADDRESS'].filter((k) => !process.env[k]),
    wallet: wallet && { address: wallet, usdcUsd6: mine?.toString() ?? null, maxUsd6: mine === null ? null : (mine > reserve ? mine - reserve : 0n).toString(), isOwner: same(wallet, p?.owner) },
    key: key && { address: key, gasUsd6: keyGas?.toString() ?? null, perPayoutUsd6: perPayout?.toString() ?? null, payoutsLeft: keyGas !== null && perPayout ? Number(keyGas / perPayout) : null, low: keyGas !== null && keyGas < MIN_KEY_GAS_USD6, tokens: atKey },
    pool: p && {
      address: p.address, owner: p.owner, payer: p.payer, keyOk: p.signerOk, paused: p.paused, balanceUsd6: p.balance.toString(), promisedUsd6: owed.toString(), totalPaidUsd6: p.totalPaid.toString(),
      maxPerPaymentUsd6: p.maxPerPayment.toString(), maxPerDayUsd6: p.maxPerDay.toString(), leftTodayUsd6: p.leftToday.toString(), tokens: inPool,
    },
  };
}

const usd6 = z.string().regex(/^[1-9]\d{0,11}$/).transform(BigInt);
const cents = usd6.refine((v) => v % 10_000n === 0n, 'Use whole cents');
export const poolAction = z.discriminatedUnion('do', [
  z.object({ do: z.literal('fund'), amountUsd6: usd6 }).strict(),
  z.object({ do: z.literal('gas'), amountUsd6: usd6 }).strict(),
  z.object({ do: z.literal('withdraw'), token: z.string().max(80).optional(), amountRaw: z.string().regex(/^[1-9]\d{0,77}$/).transform(BigInt), to: z.string().max(80) }).strict(),
  z.object({ do: z.literal('pause') }).strict(),
  z.object({ do: z.literal('unpause') }).strict(),
  z.object({ do: z.literal('limits'), perPaymentUsd6: cents, perDayUsd6: cents }).strict(),
  z.object({ do: z.literal('useKey') }).strict(),
]).refine((v) => v.do !== 'limits' || v.perPaymentUsd6 <= v.perDayUsd6, { path: ['perPaymentUsd6'], message: 'One payment can’t be more than the daily limit' });
/** The key is online and the contract can't take gas money back from it, so it never needs much. */
const MAX_KEY_GAS_USD6 = 5_000_000n;
const refuse = (message: string, path = '') => new ApiError('VALIDATION', { issues: [{ path, message }] });

/** Builds one call for the admin's wallet, after running it on Arc as that wallet. Nothing is sent from here. */
export async function buildPoolAction(b: z.infer<typeof poolAction>, wallet: string | null) {
  if (!wallet) throw refuse('Your Ownback wallet isn’t ready yet. Open the app once, then try again.');
  const p = await poolInfo(true).catch(() => { throw new ApiError('UPSTREAM', { reason: 'arc' }); });
  const key = signerAddress();
  const [balance, reserve] = await Promise.all([chain.usdc(wallet), chain.reserve()]);
  const spend = (amount: bigint) => { const max = balance > reserve ? balance - reserve : 0n; if (amount > max) throw new ApiError('INSUFFICIENT_FREE', { availableUsd6: max.toString(), where: 'arc' }); };
  const pool = () => { if (!p) throw refuse('No pool is set up yet.'); return p; };
  const own = (data: Hex, label: string): ArcCall => {
    if (!same(pool().owner, wallet)) throw refuse('Only the pool’s owner wallet can do this. Sign in with that wallet.');
    spend(0n);
    return { to: pool().address, value: '0', data, label };
  };
  let call: ArcCall;
  switch (b.do) {
    case 'fund': spend(b.amountUsd6); call = { ...arcTransferCall(pool().address, b.amountUsd6), label: 'Add USDC to the rewards pool' }; break;
    case 'gas': {
      if (!key) throw refuse('REWARDS_SIGNER_KEY is not set on the server.');
      if (b.amountUsd6 + (await chain.usdc(key)) > MAX_KEY_GAS_USD6) throw refuse(`Keep at most ${formatUsd(MAX_KEY_GAS_USD6)} on the payout key: the pool can’t take gas money back from it.`);
      spend(b.amountUsd6); call = { ...arcTransferCall(key, b.amountUsd6), label: 'Add gas money to the payout key' }; break;
    }
    case 'withdraw': {
      const token = b.token ? evmToken(b.token) : USDC.arc.value;
      const to = evmRecipient(b.to);
      if ([pool().address, key, pool().payer, token].some((x) => same(x, to))) throw refuse('Send it to a wallet you control, not to the pool, the payout key or the token itself.', 'to');
      call = own(encodeFunctionData({ abi: POOL_ABI, functionName: 'withdraw', args: [token as Hex, to, b.amountRaw] }), 'Withdraw from the rewards pool'); break;
    }
    case 'pause': call = own(encodeFunctionData({ abi: POOL_ABI, functionName: 'pause' }), 'Pause payouts'); break;
    case 'unpause': call = own(encodeFunctionData({ abi: POOL_ABI, functionName: 'unpause' }), 'Start payouts again'); break;
    case 'limits': call = own(encodeFunctionData({ abi: POOL_ABI, functionName: 'setLimits', args: [b.perPaymentUsd6, b.perDayUsd6] }), 'Change the pool’s limits'); break;
    case 'useKey':
      if (!key) throw refuse('REWARDS_SIGNER_KEY is not set on the server.');
      call = own(encodeFunctionData({ abi: POOL_ABI, functionName: 'setPayer', args: [key as Hex] }), 'Let this server’s key pay');
  }
  const why = await chain.tryCall(wallet, call);
  if (why) throw refuse(`Arc would refuse this: ${why}`);
  const { label, ...c } = call;
  return { action: { kind: 'evm_calls' as const, chain: 'arc' as const, calls: [c], labels: [label], summary: label } };
}
function evmToken(address: string) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new ApiError('VALIDATION', { reason: 'bad_address' });
  return address;
}

/** What a sent transaction really did, read from Arc, for the admin log. */
export async function readPoolTx(hash: string, wallet: string | null): Promise<{ action: string; detail: Record<string, string> }> {
  const p = await poolInfo(true).catch(() => null);
  const t = await chain.tx(hash);
  if (!t) throw new ApiError('TX_NOT_FOUND', { chain: 'arc' });
  if (!t.ok) throw new ApiError('TX_REVERTED', { chain: 'arc' });
  const other = refuse('That transaction isn’t about the pool.');
  if (!same(t.from, wallet)) throw other;
  const abi = same(t.to, p?.address) ? POOL_ABI : same(t.to, USDC.arc.value) ? erc20Abi : null;
  if (!abi) throw other;
  let d: { functionName: string; args?: readonly unknown[] };
  try { d = decodeFunctionData({ abi: abi as typeof POOL_ABI, data: t.input }); } catch { throw other; }
  const args = (d.args ?? []).map(String);
  if (abi === erc20Abi) {
    const what = d.functionName !== 'transfer' ? null : same(args[0], p?.address) ? 'pool_fund' : same(args[0], signerAddress()) ? 'pool_gas' : null;
    if (!what) throw other;
    return { action: what, detail: { tx: hash, usd6: args[1]! } };
  }
  return { action: `pool_${d.functionName}`, detail: { tx: hash, args: args.join(',') } };
}

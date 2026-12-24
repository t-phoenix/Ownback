/** The rewards pool on Arc (contracts/src/OwnbackRewardsPool.sol). The server key can only call `pay`, inside the contract's limits. Owner calls are signed by the owner's own wallet (admin-pool.ts). */
import { createPublicClient, encodeFunctionData, http, keccak256, parseAbi, parseEventLogs, type Hex, type TransactionReceipt } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { mockChain } from '../env.js';
import { arcChain } from '../keeper.js';

export const POOL_ABI = parseAbi([
  'function pay(bytes32 id, address to, uint256 amount)',
  'function paid(bytes32 id) view returns (bool)',
  'function status() view returns (uint256 balance, uint256 totalPaid, uint256 maxPerPayment, uint256 maxPerDay, uint256 leftToday, bool paused, address payer)',
  'function owner() view returns (address)',
  'function withdraw(address token, address to, uint256 amount)',
  'function pause()',
  'function unpause()',
  'function setLimits(uint256 perPayment, uint256 perDay)',
  'function setPayer(address p)',
  'event Paid(bytes32 indexed id, address indexed to, uint256 amount)',
]);

export type PoolInfo = { address: string; owner: string; payer: string; balance: bigint; totalPaid: bigint; maxPerPayment: bigint; maxPerDay: bigint; leftToday: bigint; paused: boolean; signerOk: boolean; signerGas: bigint };
export type PaidEvent = { id: string; to: string; amount: bigint; txHash: string };
export interface Pool {
  info(): Promise<PoolInfo>;
  paid(id: string): Promise<boolean>;
  /** Signs the payment and returns its hash before sending, so the hash is saved even if we crash mid-send. */
  prepare(id: string, to: string, amount: bigint): Promise<{ hash: string; send: () => Promise<void> }>;
  receipt(hash: string): Promise<'success' | 'reverted' | null>;
  history(): Promise<PaidEvent[]>;
}

/** Redemption uuid ↔ the contract's bytes32 id, both ways, so the chain alone can rebuild the book. */
export const poolId = (uuid: string): Hex => `0x${uuid.replace(/-/g, '').padEnd(64, '0')}`;
export const uuidOf = (id: string): string | null => {
  const m = id.match(/^0x([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})0{32}$/i);
  return m ? m.slice(1).join('-').toLowerCase() : null;
};

/** Most gas one payout uses: 156,897 for a first payment simulated on Arc mainnet (24 Dec 2026), rounded up. */
export const PAY_GAS = 170_000n;

/** Receipts of every transaction that moved a token out of `address`, from Alchemy's index (its free plan searches logs only 10 blocks at a time). */
export async function outgoingReceipts(address: string) {
  const rpc = createPublicClient({ chain: arcChain, transport: http(arcChain.rpcUrls.default.http[0], { timeout: 15_000 }) });
  const hashes = new Set<Hex>();
  let pageKey: string | undefined;
  do {
    const r = (await rpc.request({ method: 'alchemy_getAssetTransfers' as never, params: [{ fromBlock: '0x0', toBlock: 'latest', fromAddress: address, category: ['erc20'], maxCount: '0x3e8', ...(pageKey ? { pageKey } : {}) }] as never })) as { transfers: { hash: Hex }[]; pageKey?: string };
    for (const t of r.transfers) hashes.add(t.hash);
    pageKey = r.pageKey;
  } while (pageKey);
  const all = [...hashes], out: TransactionReceipt[] = [];
  // shortcut: one receipt read per payment, ten at a time; save the last block read once there are thousands.
  for (let i = 0; i < all.length; i += 10) out.push(...await Promise.all(all.slice(i, i + 10).map((hash) => rpc.getTransactionReceipt({ hash }))));
  return out;
}

/** Address of the key this server pays with, or null when it isn't set or isn't a key. */
export function signerAddress(): string | null {
  const k = process.env.REWARDS_SIGNER_KEY;
  if (!k) return null;
  try { return privateKeyToAccount((k.startsWith('0x') ? k : `0x${k}`) as Hex).address; } catch { return null; }
}

function chainPool(address: `0x${string}`): Pool {
  const rpc = createPublicClient({ chain: arcChain, transport: http(arcChain.rpcUrls.default.http[0], { timeout: 10_000 }) });
  const signer = () => {
    const k = process.env.REWARDS_SIGNER_KEY;
    if (!k) throw new Error('REWARDS_SIGNER_KEY not set');
    return privateKeyToAccount((k.startsWith('0x') ? k : `0x${k}`) as Hex);
  };
  return {
    async info() {
      const [[balance, totalPaid, maxPerPayment, maxPerDay, leftToday, paused, payer], owner] = await Promise.all([rpc.readContract({ address, abi: POOL_ABI, functionName: 'status' }), rpc.readContract({ address, abi: POOL_ABI, functionName: 'owner' })]);
      const me = signerAddress() as Hex | null;
      const signerGas = me ? await rpc.getBalance({ address: me }) : 0n;
      return { address, owner, payer, balance, totalPaid, maxPerPayment, maxPerDay, leftToday, paused, signerOk: me?.toLowerCase() === payer.toLowerCase(), signerGas: signerGas / 1_000_000_000_000n };
    },
    paid: (id) => rpc.readContract({ address, abi: POOL_ABI, functionName: 'paid', args: [poolId(id)] }),
    async prepare(id, to, amount) {
      const account = signer();
      const data = encodeFunctionData({ abi: POOL_ABI, functionName: 'pay', args: [poolId(id), to as Hex, amount] });
      const req = await rpc.prepareTransactionRequest({ account, chain: arcChain, to: address, data });
      const raw = await account.signTransaction(req as Parameters<typeof account.signTransaction>[0]);
      return { hash: keccak256(raw), send: async () => { await rpc.sendRawTransaction({ serializedTransaction: raw }); } };
    },
    receipt: (hash) => rpc.getTransactionReceipt({ hash: hash as Hex }).then((r) => r.status, (e: Error) => { if (e.name === 'TransactionReceiptNotFoundError') return null; throw e; }),
    async history() {
      const logs = (await outgoingReceipts(address)).flatMap((r) => parseEventLogs({ abi: POOL_ABI, eventName: 'Paid', logs: r.logs.filter((l) => l.address.toLowerCase() === address.toLowerCase()) }));
      const out = logs.map((l) => ({ id: l.args.id, to: l.args.to, amount: l.args.amount, txHash: l.transactionHash }));
      // The contract keeps its own total, so an index that is behind can't pass as "everything matches".
      if (out.reduce((sum, e) => sum + e.amount, 0n) < (await this.info()).totalPaid) throw new Error('payments missing from the index');
      return out;
    },
  };
}

/** MOCK_CHAIN: a $100 pool in memory with the contract's rules. */
export function memoryPool(balance = 100_000_000n): Pool & { events: PaidEvent[] } {
  const events: PaidEvent[] = [];
  let left = balance;
  return {
    events,
    info: async () => ({ address: '0x0000000000000000000000000000000000000000', owner: '0x0000000000000000000000000000000000000001', payer: '0x0000000000000000000000000000000000000002', maxPerDay: 100_000_000n, balance: left, totalPaid: events.reduce((s, e) => s + e.amount, 0n), maxPerPayment: 50_000_000n, leftToday: 100_000_000n, paused: false, signerOk: true, signerGas: 1_000_000n }),
    paid: async (id) => events.some((e) => e.id === poolId(id)),
    prepare: async (id, to, amount) => {
      const hash = keccak256(poolId(id));
      return { hash, send: async () => {
        if (events.some((e) => e.id === poolId(id))) throw new Error('AlreadyPaid');
        if (amount > left) throw new Error('InsufficientBalance');
        left -= amount; events.push({ id: poolId(id), to, amount, txHash: hash });
      } };
    },
    receipt: async (hash) => (events.some((e) => e.txHash === hash) ? 'success' : null),
    history: async () => events,
  };
}

let current: Pool | null | undefined;
export function getPool(): Pool | null {
  if (current !== undefined) return current;
  const a = process.env.REWARDS_POOL_ADDRESS;
  current = a && /^0x[0-9a-fA-F]{40}$/.test(a) ? chainPool(a as Hex) : mockChain() ? memoryPool() : null;
  return current;
}
/** Test seam. */
export function setPool(p: Pool | null | undefined) { current = p; }

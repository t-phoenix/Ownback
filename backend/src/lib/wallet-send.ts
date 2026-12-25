/**
 * Send money out of the user's own wallets (Send, and Delete wallet's sweep). The user signs every move.
 * Arc: plain USDC `transfer` calls from the user's wallet (plus vault `withdraw` for any free vault balance).
 * Solana: one relay-paid tx of SPL `transferChecked` per mint; the relay pays gas and the recipient's token-account rent.
 */
import { PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type TransactionInstruction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { decodeEventLog, encodeFunctionData, getAddress, isAddress, parseAbi, type Hex } from 'viem';
import { USDC } from '../shared/chains.js';
import { ApiError } from '../shared/errors.js';
import { ARC_GAS_BUFFER_USD6, arcPublic, vaultAddress } from './buy-pipeline.js';
import { msgHash, requireRelay, solRpc, tokenProgramOf } from './jupiter-swap.js';
import { newId } from './ids.js';

const ERC20 = parseAbi(['function transfer(address to, uint256 amount) returns (bool)', 'event Transfer(address indexed from, address indexed to, uint256 value)']);
const VAULT = parseAbi(['function free(address) view returns (uint256)', 'function withdraw(uint256 amount)']);
export type ArcCall = { to: string; data: Hex; value: '0'; label: string };

/** A checksummed EVM address, or VALIDATION bad_address. Never the sender's own. */
export function evmRecipient(to: string, self?: string | null): `0x${string}` {
  if (!isAddress(to, { strict: false })) throw new ApiError('VALIDATION', { reason: 'bad_address' });
  const a = getAddress(to);
  if (self && a.toLowerCase() === self.toLowerCase()) throw new ApiError('VALIDATION', { reason: 'self_send' });
  if (/^0x0{40}$/i.test(a) || a.toLowerCase() === USDC.arc.value.toLowerCase()) throw new ApiError('VALIDATION', { reason: 'bad_address' });
  return a;
}

/** A Solana wallet address (on the curve, so not a program account), or VALIDATION bad_address. */
export function solRecipient(to: string, self?: string | null): PublicKey {
  let pk: PublicKey;
  try { pk = new PublicKey(to.trim()); } catch { throw new ApiError('VALIDATION', { reason: 'bad_address' }); }
  if (!PublicKey.isOnCurve(pk.toBytes())) throw new ApiError('VALIDATION', { reason: 'bad_address' });
  if (self && pk.toBase58() === self) throw new ApiError('VALIDATION', { reason: 'self_send' });
  return pk;
}

/** Arc gas the user's wallet pays for `calls` txs (Arc gas is the same USDC, 18 dp). Doubled for headroom. */
export async function arcReserveUsd6(calls: number): Promise<bigint> {
  try {
    const wei = await arcPublic().getGasPrice();
    const r = (wei * 120_000n * BigInt(calls) * 2n) / 10n ** 12n;
    return r > 1_000n ? r : 1_000n;
  } catch { return ARC_GAS_BUFFER_USD6; }
}

export async function arcVaultFree(evmAddress: string): Promise<bigint> {
  try { return await arcPublic().readContract({ address: vaultAddress(), abi: VAULT, functionName: 'free', args: [evmAddress as Hex] }); }
  catch { return 0n; } // no vault configured, or RPC blip: nothing to pull back
}

export function arcTransferCall(to: string, amount: bigint): ArcCall {
  return { to: USDC.arc.value, value: '0', label: 'Send USDC', data: encodeFunctionData({ abi: ERC20, functionName: 'transfer', args: [to as Hex, amount] }) };
}

export function arcVaultWithdrawCall(amount: bigint): ArcCall {
  return { to: vaultAddress(), value: '0', label: 'Take your USDC out of the vault', data: encodeFunctionData({ abi: VAULT, functionName: 'withdraw', args: [amount] }) };
}

/** USDC that `from` sent in this Arc tx, read from its receipt: the server never trusts the client's amount. */
export async function arcSentUsd6(txHash: string, from: string, to?: string): Promise<bigint> {
  const r = await arcPublic().getTransactionReceipt({ hash: txHash as Hex }).catch(() => null);
  if (!r) throw new ApiError('TX_NOT_FOUND', { chain: 'arc' });
  if (r.status !== 'success') throw new ApiError('TX_REVERTED', { chain: 'arc' });
  return sentInLogs(r.logs, from, to);
}
/** Pure half of arcSentUsd6. */
export function sentInLogs(logs: readonly { address: string; data: Hex; topics: readonly Hex[] }[], from: string, to?: string): bigint {
  let sum = 0n;
  for (const l of logs) {
    if (l.address.toLowerCase() !== USDC.arc.value.toLowerCase()) continue;
    try {
      const ev = decodeEventLog({ abi: ERC20, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
      if (ev.eventName === 'Transfer' && ev.args.from.toLowerCase() === from.toLowerCase() && (!to || ev.args.to.toLowerCase() === to.toLowerCase())) sum += ev.args.value;
    } catch { /* another event */ }
  }
  return sum;
}

/** Solana refuses an account left holding less than this (rent-exempt minimum of an empty account). */
export const SOL_RENT_MIN = 890_880n;
/** Why `amount` lamports can't go from a wallet holding `have` to one holding `theirs`; null = fine. The relay pays the fee. */
export function solAmountProblem(amount: bigint, have: bigint, theirs: bigint): 'not_enough' | 'sol_leftover' | 'sol_too_small' | null {
  if (amount > have) return 'not_enough';
  if (have !== amount && have - amount < SOL_RENT_MIN) return 'sol_leftover';
  if (theirs + amount < SOL_RENT_MIN) return 'sol_too_small';
  return null;
}

export type SolItem = { mint: string; decimals: number; raw: bigint };

/**
 * Relay-paid Solana tx moving `items` (and optionally all `lamports`) from `owner` to `to`.
 * Adds items in order while the tx fits in one packet; `included` says how many made it.
 */
export async function buildSolSend(owner: string, to: PublicKey, items: SolItem[], lamports = 0n) {
  const relay = requireRelay();
  const ownerPk = new PublicKey(owner);
  const { blockhash } = await solRpc().getLatestBlockhash();
  const ixs: TransactionInstruction[] = [];
  if (lamports > 0n) ixs.push(SystemProgram.transfer({ fromPubkey: ownerPk, toPubkey: to, lamports }));
  const compile = (list: TransactionInstruction[]) =>
    new VersionedTransaction(new TransactionMessage({ payerKey: relay.publicKey, recentBlockhash: blockhash, instructions: list }).compileToV0Message());
  const fits = (tx: VersionedTransaction) => { try { return tx.serialize().length <= 1232; } catch { return false; } };
  let tx = compile(ixs);
  let included = 0;
  for (const it of items) {
    const program = await tokenProgramOf(it.mint);
    const mint = new PublicKey(it.mint);
    const from = getAssociatedTokenAddressSync(mint, ownerPk, false, program);
    const dest = getAssociatedTokenAddressSync(mint, to, false, program);
    const next = [...ixs,
      createAssociatedTokenAccountIdempotentInstruction(relay.publicKey, dest, to, mint, program),
      createTransferCheckedInstruction(from, mint, dest, ownerPk, it.raw, it.decimals, [], program)];
    const t = compile(next);
    if (!fits(t)) break;
    ixs.splice(0, ixs.length, ...next); tx = t; included++;
  }
  if (!ixs.length) throw new ApiError('VALIDATION', { reason: 'nothing_to_send' });
  tx.sign([relay]);
  return { txBase64: Buffer.from(tx.serialize()).toString('base64'), msgHash: msgHash(tx), feePayer: relay.publicKey.toBase58(), included };
}

// shortcut: pending Solana sends live in memory (10 min), so a server restart between build and sign means "try again"; move to a table if that bites.
const pending = new Map<string, { userId: string; hash: string; at: number; sent?: SentInfo }>();
/** What Activity shows for a send. Never the recipient. */
export type SentInfo = { chain: 'arc' | 'solana'; token: string; qty: string; amountUsd6?: string; assetId?: string };
export function rememberSend(userId: string, hash: string, sent?: SentInfo): string {
  for (const [k, v] of pending) if (Date.now() - v.at > 600_000) pending.delete(k);
  const id = newId();
  pending.set(id, { userId, hash, at: Date.now(), ...(sent ? { sent } : {}) });
  return id;
}
/** The exact message we built for this user, once. */
export function takeSend(id: string, userId: string): { hash: string; sent?: SentInfo } {
  const p = pending.get(id);
  if (!p || p.userId !== userId || Date.now() - p.at > 600_000) throw new ApiError('NOT_FOUND');
  pending.delete(id);
  return { hash: p.hash, ...(p.sent ? { sent: p.sent } : {}) };
}

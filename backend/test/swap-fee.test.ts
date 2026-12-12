import { describe, expect, it } from 'vitest';
import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { gasLamports, maxGas, checkOwnerSigned } from '../src/lib/swap-fee.js';
import { ultraMinUsd6 } from '../src/lib/jupiter-price.js';
import { msgHash } from '../src/lib/jupiter-swap.js';

const BUDGET = 'ComputeBudget111111111111111111111111111111';
const limit = (n: number) => { const b = Buffer.alloc(5); b[0] = 2; b.writeUInt32LE(n, 1); return { programId: BUDGET, data: b }; };
const price = (n: bigint) => { const b = Buffer.alloc(9); b[0] = 3; b.writeBigUInt64LE(n, 1); return { programId: BUDGET, data: b }; };

describe('D50 gas maths', () => {
  it('signatures plus limit × price, rounded up', () => {
    // 300k CU × 1001 µlamports = 300.3 → 301 lamports priority
    expect(gasLamports([limit(300_000), price(1001n)], 2)).toBe(10_000 + 301);
    expect(gasLamports([], 1)).toBe(5_000);
  });
  it('the cap covers both signers and the priority ceiling', () => {
    expect(maxGas(2)).toBe(110_000);
    expect(maxGas(1)).toBe(105_000);
  });
});

describe("Jupiter's gasless minimum", () => {
  it('reads it from the message', () => {
    expect(ultraMinUsd6('Minimum $5 for gasless')).toBe(5_000_000n);
    expect(ultraMinUsd6('Minimum $10.5 for gasless')).toBe(10_500_000n);
    expect(ultraMinUsd6('Insufficient funds')).toBeNull();
    expect(ultraMinUsd6(null)).toBeNull();
  });
});

describe('checkOwnerSigned (gasless: Jupiter signs after the buyer)', () => {
  const payer = Keypair.generate(), owner = Keypair.generate();
  const make = () => new VersionedTransaction(new TransactionMessage({
    payerKey: payer.publicKey, recentBlockhash: '11111111111111111111111111111111',
    instructions: [SystemProgram.transfer({ fromPubkey: owner.publicKey, toPubkey: payer.publicKey, lamports: 1 })],
  }).compileToV0Message());

  it('accepts our message with only the buyer signed', () => {
    const tx = make(); const hash = msgHash(tx); tx.sign([owner]);
    expect(() => checkOwnerSigned(Buffer.from(tx.serialize()).toString('base64'), hash, owner.publicKey.toBase58())).not.toThrow();
  });
  it('refuses an unsigned or changed message', () => {
    const tx = make(); const hash = msgHash(tx);
    expect(() => checkOwnerSigned(Buffer.from(tx.serialize()).toString('base64'), hash, owner.publicKey.toBase58())).toThrow();
    tx.sign([owner]);
    expect(() => checkOwnerSigned(Buffer.from(tx.serialize()).toString('base64'), 'x'.repeat(64), owner.publicKey.toBase58())).toThrow();
  });
});

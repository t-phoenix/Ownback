import { describe, expect, it } from 'vitest';
import { Keypair, PublicKey } from '@solana/web3.js';
import { ApiError } from '../src/shared/errors.js';
import { evmRecipient, rememberSend, solAmountProblem, solRecipient, takeSend } from '../src/lib/wallet-send.js';

const reason = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof ApiError ? (e.details as { reason?: string })?.reason ?? e.code : String(e); } return 'ok'; };

describe('send recipients', () => {
  it('accepts a real EVM address and checksums it', () => {
    expect(evmRecipient('0x52908400098527886e0f7030069857d2e4169ee7')).toBe('0x52908400098527886E0F7030069857D2E4169EE7');
  });
  it('refuses junk, zero, the USDC contract and self-sends on Arc', () => {
    expect(reason(() => evmRecipient('0x123'))).toBe('bad_address');
    expect(reason(() => evmRecipient(`0x${'0'.repeat(40)}`))).toBe('bad_address');
    expect(reason(() => evmRecipient('0x3600000000000000000000000000000000000000'))).toBe('bad_address');
    expect(reason(() => evmRecipient('0x52908400098527886e0f7030069857d2e4169ee7', '0x52908400098527886E0F7030069857D2E4169EE7'))).toBe('self_send');
  });
  it('accepts a Solana wallet, refuses program-derived (off-curve) accounts and self-sends', () => {
    const w = Keypair.generate().publicKey.toBase58();
    expect(solRecipient(w).toBase58()).toBe(w);
    const [pda] = PublicKey.findProgramAddressSync([Buffer.from('x')], new PublicKey('11111111111111111111111111111111'));
    expect(reason(() => solRecipient(pda.toBase58()))).toBe('bad_address');
    expect(reason(() => solRecipient('not-an-address'))).toBe('bad_address');
    expect(reason(() => solRecipient(w, w))).toBe('self_send');
  });
});

describe('sending SOL', () => {
  it('sends all or leaves both wallets above the rent minimum', () => {
    expect(solAmountProblem(5_000_000n, 5_000_000n, 0n)).toBeNull(); // everything
    expect(solAmountProblem(1_000_000n, 5_000_000n, 0n)).toBeNull();
    expect(solAmountProblem(6_000_000n, 5_000_000n, 0n)).toBe('not_enough');
    expect(solAmountProblem(4_900_000n, 5_000_000n, 0n)).toBe('sol_leftover');
    expect(solAmountProblem(100_000n, 5_000_000n, 0n)).toBe('sol_too_small');
    expect(solAmountProblem(100_000n, 5_000_000n, 10_000_000n)).toBeNull(); // they already hold SOL
  });
});

describe('pending sends', () => {
  it('hands the built message back once, only to the user it was built for', () => {
    const id = rememberSend('u1', 'hash1');
    expect(reason(() => takeSend(id, 'u2'))).toBe('NOT_FOUND');
    expect(takeSend(id, 'u1')).toEqual({ hash: 'hash1' });
    expect(reason(() => takeSend(id, 'u1'))).toBe('NOT_FOUND');
  });
});

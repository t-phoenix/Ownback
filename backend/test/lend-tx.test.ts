import { describe, expect, it } from 'vitest';
import { Keypair, PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { compileLend } from '../src/lib/lend/tx.js';

const relay = Keypair.generate().publicKey;
const owner = Keypair.generate().publicKey;
const BH = '11111111111111111111111111111111';
const lenderIx = (signers: PublicKey[]) => new TransactionInstruction({
  programId: new PublicKey('jupr81YtYssSyPt8jbnGuiWon5f6x9TcDEFxYe3Bdzi'),
  keys: signers.map((pubkey) => ({ pubkey, isSigner: true, isWritable: true })),
  data: Buffer.from([1, 2, 3]),
});

describe('D49 lend tx compile', () => {
  it('relay pays and signs first, the owner is the only other signer', () => {
    const tx = compileLend(relay, owner, [SystemProgram.transfer({ fromPubkey: relay, toPubkey: owner, lamports: 19_093_200 }), lenderIx([owner])], [], BH);
    const keys = tx.message.staticAccountKeys.slice(0, tx.message.header.numRequiredSignatures).map((k) => k.toBase58());
    expect(keys).toEqual([relay.toBase58(), owner.toBase58()]);
  });

  it('refuses a third signer (a lender trying to add its own key, or a swapped owner)', () => {
    expect(() => compileLend(relay, owner, [lenderIx([owner, Keypair.generate().publicKey])], [], BH)).toThrow(/UPSTREAM|unexpected/);
    expect(() => compileLend(relay, owner, [lenderIx([Keypair.generate().publicKey])], [], BH)).toThrow();
  });

  it('refuses a tx over the 1232-byte packet', () => {
    const many = Array.from({ length: 40 }, () => new TransactionInstruction({
      programId: SystemProgram.programId, keys: [{ pubkey: Keypair.generate().publicKey, isSigner: false, isWritable: true }, { pubkey: owner, isSigner: true, isWritable: true }], data: Buffer.alloc(8),
    }));
    expect(() => compileLend(relay, owner, many, [], BH)).toThrow();
  });
});

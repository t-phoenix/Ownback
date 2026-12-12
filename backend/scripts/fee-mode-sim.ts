// D50 mainnet simulation: fee options, a SOL-paid swap and gasless. No keys, nothing sent. Run: npx tsx scripts/fee-mode-sim.ts
import { VersionedTransaction } from '@solana/web3.js';
import { buildSwapSol, buildSwapGasless, feeOptions } from '../src/lib/swap-fee.js';
const OWNER = process.argv[2] ?? '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'; // any on-curve wallet with SOL and a USDC account
const MSFTX = 'XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX';
const run = async (name: string, f: () => Promise<unknown>) => { try { console.log(name, 'OK', JSON.stringify(await f(), (_k, v) => typeof v === 'bigint' ? v.toString() : v).slice(0, 700)); } catch (e: any) { console.log(name, 'ERR', e.code ?? e.name, e.message, JSON.stringify(e.details ?? {}), String(e.stack).split('\n').slice(0, 4).join(' | ')); } };
await run('feeOptions', () => feeOptions(OWNER, [{ assetId: 'co:microsoft', mint: MSFTX, amountUsd6: 450_000n }]));
await run('sol', async () => {
  const b = await buildSwapSol({ owner: OWNER, mint: MSFTX, amountUsd6: 450_000n, haveUsd6: 450_000n });
  const tx = VersionedTransaction.deserialize(Buffer.from(b.txBase64, 'base64'));
  return { feePayer: b.feePayer, signers: tx.message.header.numRequiredSignatures, size: tx.serialize().length, lamports: b.networkFeeLamports, out: b.quote.outAmount };
});
await run('gasless_small_with_sol', () => buildSwapGasless({ owner: OWNER, mint: MSFTX, amountUsd6: 450_000n, haveUsd6: 450_000n }));
// Gasless: a wallet with no SOL, above Jupiter's minimum. USDC mode: Jupiter must accept a separate fee payer.
const EMPTY = process.argv[3] ?? '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
await run('gasless_15usd_no_sol', async () => { const b = await buildSwapGasless({ owner: EMPTY, mint: MSFTX, amountUsd6: 15_000_000n, haveUsd6: 15_000_000n }); return { feePayer: b.feePayer, jupiterFeeBps: b.jupiterFeeBps, requestId: !!b.requestId, out: b.quote.outAmount }; });
const { jupiterQuote, jupiterSwapInstructions } = await import('../src/lib/jupiter-price.js');
await run('usdc_payer_accepted', async () => {
  const q = await jupiterQuote({ inputMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', outputMint: MSFTX, amountRaw: 450_000n });
  const r = await jupiterSwapInstructions({ quoteResponse: q!.raw, userPublicKey: OWNER, payer: EMPTY, destinationTokenAccount: OWNER });
  return 'why' in r ? r : { ok: true, setup: r.setupInstructions.length, luts: r.addressLookupTableAddresses.length, payerIsSigner: r.swapInstruction.accounts.some((a) => a.pubkey === EMPTY) || r.setupInstructions.some((i) => i.accounts.some((a) => a.pubkey === EMPTY && a.isSigner)) };
});

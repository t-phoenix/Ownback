/**
 * Demo mode (`EXPO_PUBLIC_MOCKS=1`, dev builds only): the web's wireframe fixtures plus enough state
 * to walk every flow end to end — read → confirm → jars → buy → swap → holdings → sell, deposits, moves.
 * Nothing here talks to a chain or our API. Never active in a release build (see session.tsx).
 */
import { api, type BuyProgress, type Purchase, type ReadStep } from '../../frontend/lib/api';
import { installShotApi } from '../../frontend/lib/install-shot-api';
import * as f from '../../frontend/lib/shot-fixtures';
import { setPrivyBridge } from '../../frontend/lib/sign-action';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const hash = () => `0x${Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('')}`;

export function installMocks() {
  installShotApi();

  // Reading: six real-looking steps, one per poll, then the fixture purchase.
  let polls = 0;
  let saved = false;
  const labels = ['Read the receipt', 'Convert to dollars', 'Understand the product', 'Ask 3 private AI jurors', 'Merge their answers', 'Check which ones you can buy'];
  const start = async () => { polls = 0; saved = false; await wait(400); return { purchaseId: f.SHOT_IDS.purchase }; };
  api.createPurchaseTyped = start;
  api.createPurchaseMedia = start;
  api.purchase = async (): Promise<Purchase> => {
    polls++;
    if (polls <= labels.length) {
      const steps: ReadStep[] = labels.map((label, i) => ({ key: 'read', label, state: i < polls - 1 ? 'done' : i === polls - 1 ? 'running' : 'todo' }));
      return { ...f.purchase, status: 'reading', steps };
    }
    return { ...f.purchase, status: saved ? 'saved' : 'ready' };
  };
  api.saveDetails = async () => { polls = 0; return { ...f.purchase, status: 'reading' }; };
  api.confirmSubmitted = async () => { saved = true; await wait(300); return { ...f.purchase, status: 'saved' }; };
  api.fallback = async () => f.purchase;

  // Buy: Arc steps (signed by the demo wallet), then one Solana swap per row.
  // Well-formed vault calls, so the real arc-guard check runs (and passes) before headless signing.
  const pad = (h: string) => h.replace(/^0x/, '').padStart(64, '0');
  const VAULT = `0x${'ab'.repeat(20)}`, AMT = 38_550_000n;
  api.buy = async () => ({
    batchId: f.SHOT_IDS.batch,
    action: { kind: 'evm_calls', chain: 'arc', summary: 'demo', labels: ['Allow the vault to take this amount', 'Move USDC into your vault', 'Send USDC to your Solana wallet (CCTP)'], calls: [
      { to: '0x3600000000000000000000000000000000000000', value: '0', data: `0x095ea7b3${pad(VAULT)}${pad(AMT.toString(16))}` },
      { to: VAULT, value: '0', data: `0xb6b55f25${pad(AMT.toString(16))}` },
      { to: VAULT, value: '0', data: `0x2c05e3ab${pad(AMT.toString(16))}${pad('5')}${pad('0')}` },
    ] },
  });
  let batch: BuyProgress | null = null;
  api.arcTx = async () => { await wait(500); return { status: 'success', explorerUrl: 'https://explorer.arc.io' }; };
  api.buyArcSubmitted = async () => {
    batch = { ...f.buyDone, status: 'swap_ready', startedAt: new Date().toISOString(), boughtUsd6: '0',
      entries: f.buyDone.entries.map(e => ({ ...e, status: 'quoted', qty: undefined, spentUsd6: undefined, fillPriceUsd6: undefined })) };
    return { status: 'swap_ready' };
  };
  api.buyProgress = async () => batch ?? f.buyDone;
  // D50 demo: USDC and SOL open, gasless below Jupiter's minimum (example numbers).
  api.buyFeeOptions = async () => ({
    solPriceUsd6: '150000000',
    usdc: { available: true, charged: true, gasLamports: 110000, rentLamports: 2074080, gasUsd6: '20000', rentUsd6: '320000', totalUsd6: '340000',
      relay: { address: 'Demo1111111111111111111111111111111111111111', balanceLamports: '250000000', minLamports: '5000000', ok: true } },
    sol: { available: true, address: 'Demo2222222222222222222222222222222222222222', balanceLamports: '50000000', needLamports: '3069960', gasLamports: 105000, rentLamports: 2074080, keepLamports: 890880, needUsd6: '330000' },
    gasless: { available: false, reason: 'below_minimum', minUsd6: '5000000', rows: [{ assetId: 'demo', ok: false, reason: 'below_minimum', minUsd6: '5000000', feeBps: 1000, feeUsd6: '45000' }] },
  });
  api.feeOptions = (_a, _u) => api.buyFeeOptions('demo');
  api.buySwap = async (_b, assetId) => ({ action: { kind: 'sol_tx', txBase64: 'AA==', feePayer: 'relay', summary: `Buy ${assetId}` }, estQty: '0.1', token: 'AAPLx' });
  api.buySwapSubmit = async (_b, assetId) => {
    await wait(600);
    const done = f.buyDone.entries.find(e => e.assetId === assetId)!;
    if (batch) {
      batch.entries = batch.entries.map(e => (e.assetId === assetId ? { ...done, explorerUrl: 'https://solscan.io' } : e));
      const allDone = batch.entries.every(e => e.status === 'bought');
      batch = { ...batch, status: allDone ? 'done' : 'swapping', boughtUsd6: allDone ? f.buyDone.boughtUsd6 : done.spentUsd6 ?? '0' };
    }
    return { status: 'bought', venueTx: 'demo', explorerUrl: 'https://solscan.io', qty: done.qty ?? '0', spentUsd6: done.spentUsd6 ?? '0' };
  };

  // Sell, move to Arc, deposits.
  let sell: { id: string; at: number } | null = null;
  api.sell = async () => { sell = { id: 'sell-demo', at: Date.now() }; return { sellId: sell.id, action: { kind: 'sol_tx', txBase64: 'AA==', feePayer: 'relay', summary: 'Sell' } }; };
  api.sellSubmit = async () => { await wait(500); return { status: 'done', venueTx: 'demo', explorerUrl: 'https://solscan.io', receivedUsd6: '30500000' }; };
  api.sellProgress = async (id) => ({ sellId: id, status: sell && Date.now() - sell.at > 2500 ? 'done' : 'sent', assetId: 'co:apple', qty: '0.1319', receivedUsd6: '30500000', explorerUrl: 'https://solscan.io' });
  api.moveToArc = async () => ({ moveId: 'move-demo', action: { kind: 'sol_tx', txBase64: 'AA==', feePayer: 'relay', summary: 'Move' } });
  api.moveSubmit = async () => ({ status: 'sent', solTx: 'demo', explorerUrl: 'https://solscan.io' });
  const moveAt = Date.now();
  api.moveProgress = async (id) => ({ moveId: id, status: Date.now() - moveAt > 6000 ? 'sent' : 'attesting', amountUsd6: '5000000', links: { sol: 'https://solscan.io' } });
  api.depositAddress = async (chain) => ({ chain, address: chain === 'solana' ? f.me.solAddress! : f.me.evmAddress!, minUsd6: '1000000', sameAddressChains: ['arc', 'base', 'ethereum', 'arbitrum'] });
  // Loans (D49): every op finishes at once on the demo loan, like MOCK_CHAIN on the server.
  api.loanOp = async () => { await wait(600); return { opId: 'op-demo', status: 'done' as const, loanId: f.loan.loanId, step: 1, steps: 1 }; };
  api.walletSend = async (b) => ({ to: b.to, amountRaw: b.amountRaw, ...(b.chain === 'solana' ? { sendId: 'send-demo', action: { kind: 'sol_tx' as const, txBase64: 'AA==', feePayer: 'relay', summary: 'Send' } } : { action: { kind: 'evm_calls' as const, chain: 'arc', summary: 'Send', calls: [{ to: '0x3600000000000000000000000000000000000000', value: '0' as const, data: `0xa9059cbb${b.to.slice(2).toLowerCase().padStart(64, '0')}${BigInt(b.amountRaw).toString(16).padStart(64, '0')}` }] } }) });
  api.walletSendSubmit = async () => { await wait(500); return { status: 'done', tx: 'demo', explorerUrl: 'https://solscan.io' }; };
  api.deleteAccount = async () => {};
  api.depositWatch = async () => ({ checkedAt: new Date().toISOString() });
  api.activity = async () => ({ groups: [{ label: 'Today', items: [
    { id: 'a1', kind: 'jar_ready', title: 'Jar ready', body: 'Apple · $33.43', link: '/jars', at: new Date().toISOString() },
    { id: 'a2', kind: 'buy_done', title: 'Buy done', body: 'TSMC · 0.0258 TSMXx', link: `/buy/${f.SHOT_IDS.batch}`, at: new Date().toISOString() },
  ] }] });
  api.gmailConnect = async () => ({ authUrl: 'https://accounts.google.com' });
  api.exportData = async () => ({ me: f.me, rules: f.rules });
  api.logout = async () => {};
  api.holding = async (id) => {
    const row = f.holdings.sections.flatMap(s => s.rows).find(r => r.assetId === id) ?? f.holdings.sections[0].rows[0];
    return { ...row, spentThisYearUsd6: '955000000', avgPriceUsd6: '219800000', paidTotalUsd6: '38550000', buys: [],
      proof: { batchId: f.SHOT_IDS.batch, source: 'jar', startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), qty: row.qty, spentUsd6: row.valueUsd6, fillPriceUsd6: row.price?.usd6PerUnit,
        receipts: { count: 2, lastAt: new Date().toISOString(), lastId: f.SHOT_IDS.purchase }, arcTx: hash(), venueTx: 'demo', links: { arc: 'https://explorer.arc.io', venue: 'https://solscan.io' } },
      issuerNote: 'xStocks are tokens issued by Backed that track a share price.' };
  };
  api.exchangeQuotes = async (assetId, side, amount) => ({ assetId, side, amount, token: 'AAPLx', decimals: 8, at: new Date().toISOString(), feeIncluded: true, complete: true, options: [], others: [] });

  // Demo wallet: every signature "succeeds" after a short pause.
  setPrivyBridge({
    sendEvmTx: async () => { await wait(700); return hash(); },
    signSol: async (tx) => { await wait(500); return tx; },
    signTypedData: async () => { await wait(400); return '0xdemo'; },
  });
}

import { describe, expect, it } from 'vitest';
// Loaded by path: the frontend sits outside this package's rootDir, so tsc must not follow it.
const APP = '../../frontend/lib/fee-modes.ts';
type Mod = {
  fmtSol: (l: unknown) => string;
  feeModeViews: (o: unknown, amounts?: Record<string, string>) => { mode: string; available: boolean; off?: string; sub: string; fund?: { address: string } }[];
  feeErrorCopy: (code?: string, details?: Record<string, unknown>) => string | null;
};
const app = (await import(APP)) as Mod;

const opts = (over: Record<string, unknown> = {}) => ({
  solPriceUsd6: '150000000',
  usdc: { available: false, reason: 'relay_low', charged: true, gasLamports: 110000, rentLamports: 0, gasUsd6: '20000', rentUsd6: '0', totalUsd6: '20000',
    relay: { address: 'R'.repeat(44), balanceLamports: '1000', minLamports: '5000000', ok: false } },
  sol: { available: false, reason: 'not_enough_sol', address: 'U'.repeat(44), balanceLamports: '0', needLamports: '995880', gasLamports: 105000, rentLamports: 0, keepLamports: 890880, needUsd6: '20000' },
  gasless: { available: false, reason: 'below_minimum', minUsd6: '5000000', rows: [{ assetId: 'co:microsoft', ok: false, reason: 'below_minimum', minUsd6: '5000000', feeBps: 1000, feeUsd6: '45000' }] },
  ...over,
});

describe('D50 fee picker (web + app share this)', () => {
  it('formats lamports as SOL', () => {
    expect(app.fmtSol(1_500_000_000)).toBe('1.5 SOL');
    expect(app.fmtSol('890880')).toBe('0.00089 SOL');
    expect(app.fmtSol(0)).toBe('0 SOL');
  });

  it('says why each option is off and where to send SOL', () => {
    const [usdc, sol, gasless] = app.feeModeViews(opts(), { 'co:microsoft': '450000' });
    expect(usdc!.available).toBe(false);
    expect(usdc!.fund?.address).toBe('R'.repeat(44)); // relay address, so anyone can top it up
    expect(sol!.off).toContain('0.000995 SOL');
    expect(sol!.fund?.address).toBe('U'.repeat(44));
    expect(gasless!.off).toBe('Jupiter needs at least $5.00 per buy for gasless; this one is $0.45.');
  });

  it('no address to fund when an option is on', () => {
    const o = opts({ usdc: { ...opts().usdc, available: true, reason: undefined, relay: { ...opts().usdc.relay, ok: true } } });
    expect(app.feeModeViews(o)[0]!.fund).toBeUndefined();
  });

  it('every card shows the same rows, and a sub-cent fee never reads $0.00', () => {
    const o = opts({ gasless: { available: true, rows: [{ assetId: 'co:microsoft', ok: true, feeBps: 10, feeUsd6: '300',
      gas: { signatureLamports: 10000, signaturePaidBy: 'jupiter', priorityLamports: 1113, priorityPaidBy: 'jupiter', rentLamports: 754475, rentPaidBy: 'jupiter' } }] } });
    const views = app.feeModeViews(o) as unknown as { sub: string; lines: [string, string][] }[];
    for (const v of views) expect(v.lines.slice(0, 4).map(([k]) => k)).toEqual(['Who pays Solana', 'Gas (most it can cost)', 'New token account', 'Comes out of']);
    expect(views[2]!.sub).toBe('Jupiter fee 0.10% · under $0.01; gas comes out of the swap price');
  });

  it('error copy for each mode', () => {
    expect(app.feeErrorCopy('KEEPER_DISABLED', { reason: 'relay_low' })).toContain('gas wallet is low');
    expect(app.feeErrorCopy('INSUFFICIENT_FREE', { where: 'sol_gas', needLamports: '1000000' })).toBe('Not enough SOL for gas. You need 0.001 SOL.');
    expect(app.feeErrorCopy('VALIDATION', { reason: 'gasless_unavailable', minUsd6: '5000000' })).toContain('$5.00');
    expect(app.feeErrorCopy('UPSTREAM', {})).toBeNull();
  });
});

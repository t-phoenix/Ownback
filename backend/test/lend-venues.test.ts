import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicKey } from '@solana/web3.js';

const KLEND = new PublicKey('KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD');
const reserveData = (ltv: number, liq: number) => { const d = Buffer.alloc(8624); d[4872] = ltv; d[4873] = liq; return d; };
let accounts: ({ owner: PublicKey; data: Buffer } | null)[] = [];
vi.mock('../src/lib/jupiter-swap.js', async (orig) => ({
  ...(await orig<typeof import('../src/lib/jupiter-swap.js')>()),
  solRpc: () => ({ getMultipleAccountsInfo: async () => accounts }),
}));
const { loanMarkets, loanPositions, readPositions, lenderInstructions, MIN_I128, _resetLendCache } = await import('../src/lib/lend/venues.js');

const NVDAX = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const R_NV = '7B66Az3tJhAo4bLkX8PzTixQ9ZGyHkkjxfVLhF26sP5q';
const R_USDC = '97zoywd8mPZsGTg8q1wdD2Wgkdrs2tqusp1Qqcxbyj7E';
// Trimmed from the live Jupiter Lend vaults response (9 Dec): vault 80 = NVDAx → USDC.
const vault80 = {
  id: 80, address: 'Dnrc3CxMiDbcLPNaDVFZKf8SapkbQE6Az2obcKfWwBke', supplyToken: { address: NVDAX, decimals: 8, price: '130.144587828595' },
  borrowToken: { address: USDC }, collateralFactor: '650', liquidationThreshold: '750', borrowRate: '445', minimumBorrowing: '1030419',
  borrowable: '251886409600', oracleSources: [{ suspended: false }],
};
const kMetrics = [
  { reserve: R_NV, liquidityToken: 'NVDAx', liquidityTokenMint: NVDAX, maxLtv: '0.55', borrowApy: '0.0002', totalSupply: '11213', totalBorrow: '2' },
  { reserve: R_USDC, liquidityToken: 'USDC', liquidityTokenMint: USDC, maxLtv: '0.8', borrowApy: '0.07297', totalSupply: '1000000', totalBorrow: '600000' },
];
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

afterEach(() => { vi.unstubAllGlobals(); _resetLendCache(); });

describe('D49 lender adapters', () => {
  it('maps Jupiter vaults and Kamino reserves to bps terms, reading Kamino liquidation LTV on-chain', async () => {
    _resetLendCache();
    accounts = [{ owner: KLEND, data: reserveData(55, 65) }, { owner: KLEND, data: reserveData(80, 90) }];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('borrow/vaults') ? json([vault80]) : json(kMetrics))));
    const m = await loanMarkets();
    expect(m.find((x) => x.venue === 'jupiter')).toMatchObject({ assetId: 'co:nvidia', ref: '80', maxLtvBps: 6_500, liqLtvBps: 7_500, rateBps: 445, minBorrowUsd6: 1_030_419n, paused: false });
    expect(m.find((x) => x.venue === 'kamino')).toMatchObject({ assetId: 'co:nvidia', ref: R_NV, maxLtvBps: 5_500, liqLtvBps: 6_500, rateBps: 730, availableUsd6: 400_000_000_000n });
  });

  it('drops a Kamino reserve when the on-chain byte disagrees with the API (layout moved: never guess)', async () => {
    accounts = [{ owner: KLEND, data: reserveData(60, 70) }, { owner: KLEND, data: reserveData(80, 90) }];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('borrow/vaults') ? json([]) : json(kMetrics))));
    _resetLendCache();
    expect((await loanMarkets()).filter((x) => x.venue === 'kamino')).toEqual([]);
  });

  it('reads a Jupiter position as vault:position with debt incl. dust', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('borrow/vaults') ? json([vault80])
      : String(url).includes('borrow/positions') ? json([{ id: 1162, vaultId: 80, supply: '165316863', borrow: '19967404', dustBorrow: '3' }])
      : json(null))));
    const p = (await loanPositions('3x86a8mi6ryFNYjAr822YSh6KRGq1YGBJLxoUjx2VUYh')).filter((x) => x.venue === 'jupiter');
    expect(p[0]).toMatchObject({ ref: '80:1162', debtUsd6: 19_967_407n, maxLtvBps: 6_500, liqLtvBps: 7_500 });
    expect(p[0]!.collateral[0]).toMatchObject({ assetId: 'co:nvidia', raw: 165_316_863n });
    expect(p[0]!.collateralUsd6).toBe(215_150_948n); // 1.65316863 × $130.144587…
  });

  it('prices Kamino stock now, not at the account\'s last on-chain refresh, and keeps each stock\'s own limits', async () => {
    accounts = [{ owner: KLEND, data: reserveData(55, 65) }, { owner: KLEND, data: reserveData(80, 90) }];
    const priced = [{ ...kMetrics[0]!, totalSupply: '1000', totalSupplyUsd: '136000' }, kMetrics[1]!];
    // Shaped like the live answer of 23 Dec: marketValueSf was $586.40 while the fresh total was $543.78.
    const ob = { obligationAddress: 'ob', state: { deposits: [{ depositReserve: R_NV, depositedAmount: '399836985', marketValueSf: '676071106975336891863' }] },
      refreshedStats: { borrowLimit: '299.07', userTotalBorrow: '100', userTotalCollateralDeposit: '543.778299', liquidationLtv: '0.65' } };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('borrow/vaults') ? json([]) : String(url).includes('borrow/positions') ? json([]) : String(url).includes('/obligations') ? json([ob]) : json(priced))));
    _resetLendCache();
    const [p] = await loanPositions('3x86a8mi6ryFNYjAr822YSh6KRGq1YGBJLxoUjx2VUYh');
    expect(p).toMatchObject({ collateralUsd6: 543_778_299n, limitUsd6: 299_070_000n, debtUsd6: 100_000_000n });
    expect(p!.collateral[0]).toMatchObject({ valueUsd6: 543_778_299n, maxLtvBps: 5_500, liqLtvBps: 6_500 });
  });

  it('one lender down: the other still shows, and anything that acts on loans refuses', async () => {
    accounts = [{ owner: KLEND, data: reserveData(55, 65) }, { owner: KLEND, data: reserveData(80, 90) }];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('borrow/vaults') ? json([vault80]) : String(url).includes('borrow/positions') ? json([{ id: 1, vaultId: 80, supply: '100000000', borrow: '1000000' }]) : json({}, 503))));
    _resetLendCache();
    const r = await readPositions('3x86a8mi6ryFNYjAr822YSh6KRGq1YGBJLxoUjx2VUYh');
    expect(r).toMatchObject({ down: ['kamino'], positions: [{ venue: 'jupiter' }] });
    await expect(loanPositions('3x86a8mi6ryFNYjAr822YSh6KRGq1YGBJLxoUjx2VUYh')).rejects.toMatchObject({ code: 'UPSTREAM' });
  });

  it('asks Jupiter for repay-all + withdraw-all with the MIN_I128 sentinel and rejects foreign programs', async () => {
    const bodies: string[] = [];
    const ix = (programId: string) => ({ programId, accounts: [], data: '' });
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => { bodies.push(String(init?.body)); return json({ nftId: 0, instructions: [ix('jupr81YtYssSyPt8jbnGuiWon5f6x9TcDEFxYe3Bdzi')], addressLookupTableAddresses: [] }); }));
    await lenderInstructions('3x86a8mi6ryFNYjAr822YSh6KRGq1YGBJLxoUjx2VUYh', { venue: 'jupiter', marketRef: '80', positionRef: '1162', decimals: 8, colRaw: 0n, debtUsd6: 0n, colAll: true, debtAll: true });
    expect(JSON.parse(bodies[0]!)).toMatchObject({ vaultId: 80, positionId: 1162, colAmount: MIN_I128, debtAmount: MIN_I128 });
    vi.stubGlobal('fetch', vi.fn(async () => json({ instructions: [ix('11111111111111111111111111111111')] })));
    await expect(lenderInstructions('3x86a8mi6ryFNYjAr822YSh6KRGq1YGBJLxoUjx2VUYh', { venue: 'jupiter', marketRef: '80', positionRef: '0', decimals: 8, colRaw: 1n, debtUsd6: 0n })).rejects.toThrow();
  });
});

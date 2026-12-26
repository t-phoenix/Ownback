import { investAmount, largestRemainderCents } from '../shared/money.js';
import type { AllocationRole } from '../shared/states.js';

export type SplitPct = { maker: number; behind: number; materials: number };

export type SplitAsset = {
  assetId: string;
  role: AllocationRole;
  /** Relative weight inside its role group (default 1). */
  weight?: number;
};

export type SplitRow = {
  assetId: string;
  role: AllocationRole;
  amountUsd6: bigint;
};

/**
 * Split invest amount across maker / behind / materials in whole cents (D18).
 * Empty behind/materials → share goes to maker. Untokenized maker → fallbackAsset.
 * Wireframe Confirm: $47.75 @ 70/20/10 → 33.43 / 3.18+3.18+3.19 / 2.39+2.38.
 */
export function splitInvest(opts: {
  amountUsd6: bigint;
  rateBps: number;
  split: SplitPct;
  makers: SplitAsset[];
  behind: SplitAsset[];
  materials: SplitAsset[];
  fallbackAsset: string;
  makerOnly?: boolean;
}): { investUsd6: bigint; rows: SplitRow[]; notListed: boolean } {
  const { split } = opts;
  if (split.maker + split.behind + split.materials !== 100) {
    throw new Error('split must sum to 100');
  }

  const investUsd6 = investAmount(opts.amountUsd6, opts.rateBps);

  let makers = opts.makers;
  let behind = opts.makerOnly ? [] : opts.behind;
  let materials = opts.makerOnly ? [] : opts.materials;

  // Untokenized maker → fallback as maker role
  if (makers.length === 0) {
    makers = [{ assetId: opts.fallbackAsset, role: 'fallback' }];
  }

  let makerPct = split.maker;
  let behindPct = split.behind;
  let materialsPct = split.materials;
  if (behind.length === 0) {
    makerPct += behindPct;
    behindPct = 0;
  }
  if (materials.length === 0) {
    makerPct += materialsPct;
    materialsPct = 0;
  }

  if (makers.length === 0 && behind.length === 0 && materials.length === 0) {
    return { investUsd6, rows: [], notListed: true };
  }

  // Group cents: maker half-up, behind floor of its share, materials = residual (matches Confirm $47.75).
  const totalCents = investUsd6 / 10_000n;
  const makerCents = (totalCents * BigInt(makerPct) * 2n + 100n) / 200n; // half-up
  const behindCents = (totalCents * BigInt(behindPct)) / 100n;
  const materialsCents = totalCents - makerCents - behindCents;
  const groupTotals = [makerCents * 10_000n, behindCents * 10_000n, materialsCents * 10_000n];

  const rows: SplitRow[] = [];
  const pushGroup = (assets: SplitAsset[], total: bigint, defaultRole: AllocationRole) => {
    if (total === 0n || assets.length === 0) return;
    // Sort by assetId so equal-weight LR ties match docs/03 Confirm (Corning / gold get the spare cent).
    const ordered = [...assets].sort((a, b) => a.assetId.localeCompare(b.assetId));
    const weights = ordered.map((a) => a.weight ?? 1);
    const parts = largestRemainderCents(total, weights);
    for (let i = 0; i < ordered.length; i++) {
      rows.push({
        assetId: ordered[i]!.assetId,
        role: ordered[i]!.role ?? defaultRole,
        amountUsd6: parts[i]!,
      });
    }
  };

  pushGroup(makers, groupTotals[0]!, 'maker');
  pushGroup(behind, groupTotals[1]!, 'supplier');
  pushGroup(materials, groupTotals[2]!, 'material');

  const sum = rows.reduce((a, r) => a + r.amountUsd6, 0n);
  if (sum !== investUsd6) throw new Error(`split sum ${sum} !== invest ${investUsd6}`);

  return { investUsd6, rows, notListed: false };
}

export type BasketPart = { /** Its share of the receipt, any whole number above 0. */ weight: number; maker?: string; behind: string[]; materials: string[] };
/** A company bought through many products gets one row; beyond this many rows the small ones join the big ones. */
const MAX_ROWS = 12;

/** The same split for a receipt with many products: each product gets a share by its price, split by the user's rule, then added up per company. */
export function splitBasket(o: { amountUsd6: bigint; rateBps: number; split: SplitPct; parts: BasketPart[]; fallbackAsset: string; makerOnly?: boolean }): { investUsd6: bigint; rows: SplitRow[] } {
  const investUsd6 = investAmount(o.amountUsd6, o.rateBps), got = new Map<string, Map<AllocationRole, number>>();
  const biggest = Math.max(...o.parts.map((p) => p.weight));
  const give = (ids: string[], role: AllocationRole, share: number) => { for (const id of ids) { const m = got.get(id) ?? new Map(); m.set(role, (m.get(role) ?? 0) + share / ids.length); got.set(id, m); } };
  for (const p of o.parts) {
    const w = Math.max(1, Math.round((p.weight / biggest) * 100_000)) * 60; // 60 divides evenly among 1 to 6 companies
    const behind = o.makerOnly ? [] : p.behind, materials = o.makerOnly ? [] : p.materials;
    give([p.maker ?? o.fallbackAsset], p.maker ? 'maker' : 'fallback', w * (o.split.maker + (behind.length ? 0 : o.split.behind) + (materials.length ? 0 : o.split.materials)));
    if (behind.length) give(behind, 'supplier', w * o.split.behind);
    if (materials.length) give(materials, 'material', w * o.split.materials);
  }
  const rows = [...got].map(([assetId, m]) => ({ assetId, role: [...m].sort((a, b) => b[1] - a[1])[0]![0], w: [...m.values()].reduce((a, b) => a + b, 0) }))
    .filter((r) => r.w > 0).sort((a, b) => b.w - a.w || a.assetId.localeCompare(b.assetId)).slice(0, MAX_ROWS);
  const cents = largestRemainderCents(investUsd6, rows.map((r) => r.w));
  return { investUsd6, rows: rows.map(({ assetId, role }, i) => ({ assetId, role, amountUsd6: cents[i]! })).filter((r) => r.amountUsd6 > 0n) };
}

/** Scale selected allocation rows to a new total (partial confirm), whole cents, D18. */
export function scaleAllocations(
  rows: { assetId: string; amountUsd6: bigint }[],
  newTotalUsd6: bigint,
): { assetId: string; amountUsd6: bigint }[] {
  if (rows.length === 0) return [];
  if (newTotalUsd6 % 10_000n !== 0n) throw new Error('new total must be whole cents');
  const weights = rows.map((r) => Number(r.amountUsd6 / 10_000n));
  const parts = largestRemainderCents(newTotalUsd6, weights);
  return rows.map((r, i) => ({ assetId: r.assetId, amountUsd6: parts[i]! }));
}

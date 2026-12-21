import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { candidatesPath, curatedPath, liquidPath } from './paths.js';
import type { AssetCandidate, CandidatesFile, CuratedAsset, CuratedFile, LiquidFile } from './types.js';

function today() {
  return new Date().toISOString().slice(0, 10);
}

let curatedCache: { mtimeMs: number; file: CuratedFile; byId: Map<string, CuratedAsset>; byCompany: Map<string, CuratedAsset[]> } | null = null;

/** Parsed once per file change: verifiedMint() runs on every request and the file holds every verified xStock. */
function curatedCached() {
  const mtimeMs = statSync(curatedPath()).mtimeMs;
  if (!curatedCache || curatedCache.mtimeMs !== mtimeMs) {
    const file = JSON.parse(readFileSync(curatedPath(), 'utf8')) as CuratedFile;
    const byCompany = new Map<string, CuratedAsset[]>();
    for (const a of file.assets) {
      const k = a.companyId ?? a.assetId;
      byCompany.set(k, [...(byCompany.get(k) ?? []), a]);
    }
    curatedCache = { mtimeMs, file, byId: new Map(file.assets.map((a) => [a.assetId, a])), byCompany };
  }
  return curatedCache;
}

/** Returns a fresh copy (callers mutate it before saveCurated). */
export function loadCurated(): CuratedFile {
  return structuredClone(curatedCached().file);
}

export function saveCurated(file: CuratedFile) {
  file.updatedAt = today();
  writeFileSync(curatedPath(), `${JSON.stringify(file, null, 2)}\n`);
}

export function loadCandidates(): CandidatesFile {
  const raw = readFileSync(candidatesPath(), 'utf8');
  return JSON.parse(raw) as CandidatesFile;
}

export function saveCandidates(file: CandidatesFile) {
  file.updatedAt = today();
  writeFileSync(candidatesPath(), `${JSON.stringify(file, null, 2)}\n`);
}

export function getVerifiedAsset(assetId: string): CuratedAsset | undefined {
  return curatedCached().byId.get(assetId);
}

/** D45: every token asset of a company (its own id first if it has one). */
export function assetsOfCompany(companyId: string): CuratedAsset[] {
  return curatedCached().byCompany.get(companyId) ?? [];
}

export function listVerifiedAssets(): CuratedAsset[] {
  return curatedCached().file.assets.filter((a) => a.mints.some((m) => m.verified));
}

let liquidIds: Set<string> | null = null;
/** On the liquid list: a $50 buy cleared the fee cap when it was built. Jars trust it when a live quote is missing. */
export function isLiquid(assetId: string): boolean {
  liquidIds ??= new Set((JSON.parse(readFileSync(liquidPath(), 'utf8')) as LiquidFile).assets.map((a) => a.assetId));
  return liquidIds.has(assetId);
}

export function upsertCandidate(c: AssetCandidate): AssetCandidate {
  const file = loadCandidates();
  const i = file.candidates.findIndex(
    (x) => x.assetId === c.assetId && x.chain === c.chain && x.mint === c.mint,
  );
  if (i >= 0) {
    const prev = file.candidates[i]!;
    if (prev.status === 'promoted') return prev;
    const merged: AssetCandidate = {
      ...prev,
      ...c,
      id: prev.id,
      createdAt: prev.createdAt,
      updatedAt: new Date().toISOString(),
      evidence: mergeEvidence(prev.evidence, c.evidence),
    };
    file.candidates[i] = merged;
    saveCandidates(file);
    return merged;
  }
  file.candidates.push(c);
  saveCandidates(file);
  return c;
}

function mergeEvidence(
  a: AssetCandidate['evidence'],
  b: AssetCandidate['evidence'],
): AssetCandidate['evidence'] {
  const byKind = new Map(a.map((e) => [e.kind, e]));
  for (const e of b) byKind.set(e.kind, e);
  return [...byKind.values()];
}

export function getCandidate(id: string): AssetCandidate | undefined {
  return loadCandidates().candidates.find((c) => c.id === id);
}

export function updateCandidate(id: string, patch: Partial<AssetCandidate>): AssetCandidate | undefined {
  const file = loadCandidates();
  const i = file.candidates.findIndex((c) => c.id === id);
  if (i < 0) return undefined;
  const next = { ...file.candidates[i]!, ...patch, updatedAt: new Date().toISOString() };
  file.candidates[i] = next;
  saveCandidates(file);
  return next;
}

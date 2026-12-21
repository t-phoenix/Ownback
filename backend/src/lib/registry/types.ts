/** Mint evidence for the A1 three-source gate. */

export const EvidenceKinds = ['issuer', 'index', 'onchain'] as const;
export type EvidenceKind = (typeof EvidenceKinds)[number];

export type MintEvidence = {
  kind: EvidenceKind;
  url: string;
  note: string;
  checkedAt: string;
};

export type AssetMintRow = {
  chain: 'solana' | 'ethereum' | 'base' | 'arbitrum';
  symbol: string;
  mint: string;
  decimals: number;
  issuer: string;
  venues: string[];
  verified: boolean;
  evidence: MintEvidence[];
  /** Token logo (https), from Jupiter's token list; filled by scripts/registry-icons.ts. Display only. */
  icon?: string;
};

export type CuratedAsset = {
  assetId: string;
  name: string;
  class: 'stock' | 'commodity' | 'index' | 'crypto' | 'yield';
  /** D45: the company this token tracks, when the asset id isn't the company's own (`tok:aaplon` → `co:apple`). */
  companyId?: string;
  /** D45: one verified token per asset. */
  mints: AssetMintRow[];
};

export type CuratedFile = {
  updatedAt: string;
  assets: CuratedAsset[];
};

/** One token that passed the liquidity check, with what it measured then (never used for money). */
export type LiquidAsset = { assetId: string; symbol: string; feeBps: number; liquidityUsd: number };
export type LiquidFile = { checkedAt: string; rule: string; assets: LiquidAsset[] };

export type AssetCandidate = {
  id: string;
  assetId: string;
  name: string;
  class: CuratedAsset['class'];
  chain: AssetMintRow['chain'];
  symbol: string;
  mint: string;
  decimals?: number;
  issuer: string;
  venues: string[];
  evidence: MintEvidence[];
  source: 'scrape' | 'ai' | 'manual';
  status: 'proposed' | 'verified' | 'rejected' | 'promoted';
  onchainDecimals?: number;
  createdAt: string;
  updatedAt: string;
  rejectReason?: string;
};

export type CandidatesFile = {
  updatedAt: string;
  candidates: AssetCandidate[];
};

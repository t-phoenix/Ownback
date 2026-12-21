/** Values from docs/04. Temporary home until packages/shared (docs/03 O1, D7). */

export const PurchaseStatuses = [
  'reading',
  'read_failed',
  'needs_details',
  'ready',
  'needs_review',
  'not_listed',
  'skipped',
  'confirming',
  'saved',
  'deleted',
] as const;
export type PurchaseStatus = (typeof PurchaseStatuses)[number];

export const DepositStatuses = [
  'seen',
  'confirming',
  'forwarding',
  'needs_approval',
  'moving',
  'added',
  'below_min',
  'wrong_token',
] as const;
export type DepositStatus = (typeof DepositStatuses)[number];

export const JarStates = [
  'filling',
  'ready',
  'approved',
  'buying',
  'returning',
  'paused',
  'fees_high',
  'no_venue',
] as const;
export type JarState = (typeof JarStates)[number];

export const BuyBatchStatuses = [
  'approved',
  'executing',
  'bridging',
  'swapping',
  'done',
  'done_partial',
  'failed',
] as const;
export type BuyBatchStatus = (typeof BuyBatchStatuses)[number];

export const BuyEntryStatuses = [
  'quoted',
  'waiting',
  'sent',
  'bought',
  'returning',
  'returned',
  'paused',
] as const;
export type BuyEntryStatus = (typeof BuyEntryStatuses)[number];

export const GmailStates = [
  'none',
  'no_access',
  'scanning',
  'found',
  'caught_up',
  'revoked',
] as const;
export type GmailState = (typeof GmailStates)[number];

export const GmailMessageStatuses = ['new', 'added', 'not_product', 'matched'] as const;
export type GmailMessageStatus = (typeof GmailMessageStatuses)[number];

export const WithdrawalStatuses = ['sending', 'sent', 'failed'] as const;
export type WithdrawalStatus = (typeof WithdrawalStatuses)[number];

export const EventKinds = [
  'deposit_added',
  'rules_changed',
  'fees_high',
  'buy_reminder',
  'approval_expired',
  'solana_recipient_changing',
  'receipt_matched',
  'needs_review',
  'jar_ready',
  'fallback_used',
  'limit_warning',
  'limit_reached',
  'buy_done',
  'buy_partial',
  'buy_returned',
  'buy_paused',
  'withdraw_sent',
  'gmail_found',
  'gmail_revoked',
  'rest_ready',
  'reward_earned',
  'reward_hold_low',
  'reward_hold_reset',
  'reward_ready',
  'reward_paid',
  'reward_rejected',
] as const;
export type EventKind = (typeof EventKinds)[number];

/** Activity feed groups: each has its own icon, colour and filter chip (docs/04). */
export const ActivityCategories = ['receipt', 'buy', 'sell', 'funds', 'send', 'move', 'loan', 'rules', 'reward', 'notice'] as const;
export type ActivityCategory = (typeof ActivityCategories)[number];

export const AllocationRoles = ['maker', 'supplier', 'material', 'fallback'] as const;
export type AllocationRole = (typeof AllocationRoles)[number];

/** Reading steps, written to purchases.steps while the async read runs (D30). */
export const ReadStepKeys = ['read', 'convert', 'understand', 'jury', 'judge', 'resolve'] as const;
export type ReadStepKey = (typeof ReadStepKeys)[number];
export const ReadStepStates = ['todo', 'running', 'done', 'failed'] as const;
export type ReadStepState = (typeof ReadStepStates)[number];

/** Jury row status (D30). Only `buyable` rows get money. */
export const JuryRowStatuses = ['buyable', 'tokenized_unverified', 'not_onchain', 'private'] as const;
export type JuryRowStatus = (typeof JuryRowStatuses)[number];

/** Rewards (docs/20). */
export const RewardKinds = ['x_connect', 'x_follow', 'x_engage', 'receipt_add', 'hold', 'buy_keep', 'referral', 'link_review'] as const;
export type RewardKind = (typeof RewardKinds)[number];
export const RewardStatuses = ['draft', 'live', 'paused', 'ended'] as const;
export type RewardStatus = (typeof RewardStatuses)[number];
export type RewardClaimState = 'pending' | 'review' | 'approved' | 'rejected';
export type RewardHoldState = 'waiting' | 'active' | 'below' | 'matured' | 'failed';
export type RedemptionState = 'review' | 'claimable' | 'sending' | 'claimed' | 'rejected';

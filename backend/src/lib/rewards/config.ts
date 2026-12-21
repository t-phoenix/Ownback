import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { ApiError } from '../../shared/errors.js';
import { RewardStatuses, type RewardKind } from '../../shared/states.js';
import { envFlag } from '../env.js';

/** 1,000 points = $1 (docs/20). Fixed: changing it would change the value of points people already hold. */
export const POINTS_PER_USD = 1000n;
export const pointsToUsd6 = (p: bigint) => (p * 1_000_000n) / POINTS_PER_USD;

/** Off in production until REWARDS_ENABLED=1. */
export const rewardsEnabled = () => envFlag('REWARDS_ENABLED', process.env.NODE_ENV !== 'production');
export function requireRewards() {
  if (!rewardsEnabled()) throw new ApiError('FEATURE_OFF');
}

/** Keyed hash: X ids are short numbers, so a plain hash could be reversed. */
export function keyed(what: string): string {
  const key = process.env.SESSION_SECRET;
  if (!key && process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET is required for rewards');
  return createHmac('sha256', key || 'dev').update(`rewards:${what}`).digest('hex');
}

const usd6 = z.string().regex(/^[1-9]\d{0,14}$/);
const points = z.number().int().min(0).max(10_000_000);
const hold = z.object({ minUsd6: usd6, days: z.number().int().min(1).max(365) }).strict();
export const postIdOf = (url: string) => url.match(/^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/(\d{5,25})(?:[/?#]|$)/)?.[1] ?? null;
export const xActions = ['like', 'repost', 'reply'] as const;
export type XAction = (typeof xActions)[number];

/** What each kind needs in `params`. A new kind starts here. */
export const paramsOf = {
  x_connect: z.object({}).strict(),
  x_follow: z.object({ handle: z.string().regex(/^[A-Za-z0-9_]{1,15}$/) }).strict(),
  x_engage: z.object({
    postUrl: z.string().refine((u) => !!postIdOf(u), 'Paste the link of an X post'),
    actions: z.object({ like: points.optional(), repost: points.optional(), reply: points.optional() }).strict()
      .refine((a) => Object.values(a).some((p) => (p ?? 0) > 0), 'Give at least one action some points'),
  }).strict(),
  receipt_add: z.object({}).strict(),
  hold, buy_keep: hold, referral: hold,
  link_review: z.object({}).strict(),
} satisfies Record<RewardKind, z.ZodTypeAny>;

const base = z.object({
  title: z.string().trim().min(3).max(80),
  body: z.string().trim().max(300),
  status: z.enum(RewardStatuses),
  hidden: z.boolean(),
  points,
  maxUsers: z.number().int().min(1).max(1_000_000).nullable(),
  maxPoints: z.number().int().min(1).max(1_000_000_000).nullable(),
  perUser: z.number().int().min(1).max(1000),
  per: z.enum(['once', 'day', 'week', 'month']),
  inviteOnly: z.boolean(),
  tierBonus: z.boolean(),
  params: z.record(z.unknown()),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime().nullable(),
  sort: z.number().int().min(0).max(10_000),
}).strict();
export type CampaignInput = z.infer<typeof base>;
export const campaignPatch = base.partial();

/** Whole-campaign rules, checked on the merged result so an edit can't leave a broken campaign. */
export function checkCampaign(kind: RewardKind, c: CampaignInput): CampaignInput {
  const params = paramsOf[kind].safeParse(c.params);
  const issues = params.success ? [] : params.error.issues.map((i) => ({ path: `params.${i.path.join('.')}`, message: i.message }));
  if (c.endsAt && c.endsAt <= c.startsAt) issues.push({ path: 'endsAt', message: 'Must end after it starts' });
  if (kind !== 'x_engage' && c.points === 0 && c.status === 'live') issues.push({ path: 'points', message: 'Set the points before it goes live' });
  if (issues.length) throw new ApiError('VALIDATION', { issues });
  return { ...c, params: params.data as Record<string, unknown> };
}

const tier = z.object({ name: z.string().trim().min(1).max(20), minUsd6: usd6, days: z.number().int().min(1).max(365), multBps: z.number().int().min(10_000).max(30_000) }).strict();
export type Tier = z.infer<typeof tier>;
export const settingsPatch = z.object({
  redeemOpen: z.boolean(),
  minRedeemPoints: z.number().int().min(10).max(10_000_000).multipleOf(10),
  autoApproveUsd6: z.string().regex(/^\d{1,12}$/),
  userDailyUsd6: z.string().regex(/^\d{1,12}$/),
  totalDailyUsd6: z.string().regex(/^\d{1,12}$/),
  poolWarnUsd6: z.string().regex(/^\d{1,12}$/),
  minAccountAgeDays: z.number().int().min(0).max(365),
  checksPerDay: z.number().int().min(1).max(24),
  graceHours: z.number().int().min(1).max(336),
  leaderboardOn: z.boolean(),
  tiers: z.array(tier).max(6),
}).partial().strict();

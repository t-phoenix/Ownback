-- Rewards (docs/20-rewards.md): points for actions, redeemable for USDC on Arc from the rewards pool.
-- Points and money are bigint. 1,000 points = $1. The ledger is append-only.

CREATE TABLE reward_settings (
  id                    int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  redeem_open           boolean NOT NULL DEFAULT false,
  min_redeem_points     bigint NOT NULL DEFAULT 1000 CHECK (min_redeem_points > 0 AND min_redeem_points % 10 = 0),
  auto_approve_usd6     bigint NOT NULL DEFAULT 0 CHECK (auto_approve_usd6 >= 0),
  user_daily_usd6       bigint NOT NULL DEFAULT 25000000 CHECK (user_daily_usd6 >= 0),
  total_daily_usd6      bigint NOT NULL DEFAULT 100000000 CHECK (total_daily_usd6 >= 0),
  min_account_age_days  int NOT NULL DEFAULT 3 CHECK (min_account_age_days >= 0),
  pool_warn_usd6        bigint NOT NULL DEFAULT 20000000 CHECK (pool_warn_usd6 >= 0),
  checks_per_day        int NOT NULL DEFAULT 3 CHECK (checks_per_day BETWEEN 1 AND 24),
  grace_hours           int NOT NULL DEFAULT 48 CHECK (grace_hours BETWEEN 1 AND 336),
  leaderboard_on        boolean NOT NULL DEFAULT true,
  tiers                 jsonb NOT NULL DEFAULT '[
    {"name":"Saver","minUsd6":"25000000","days":30,"multBps":11000},
    {"name":"Builder","minUsd6":"250000000","days":90,"multBps":12500},
    {"name":"Owner","minUsd6":"1000000000","days":180,"multBps":15000}]'::jsonb,
  -- Worker lease (one runner at a time) and the last alert per level.
  lease_until           timestamptz,
  alerts                jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at            timestamptz NOT NULL DEFAULT now()
);
INSERT INTO reward_settings (id) VALUES (1);

CREATE TABLE reward_campaigns (
  id            uuid PRIMARY KEY,
  kind          text NOT NULL CHECK (kind IN ('x_connect','x_follow','x_engage','receipt_add','hold','buy_keep','referral','link_review')),
  title         text NOT NULL,
  body          text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','paused','ended')),
  hidden        boolean NOT NULL DEFAULT false,
  points        bigint NOT NULL CHECK (points >= 0),
  max_users     int CHECK (max_users > 0),
  max_points    bigint CHECK (max_points > 0),
  per_user      int NOT NULL DEFAULT 1 CHECK (per_user > 0),
  per           text NOT NULL DEFAULT 'once' CHECK (per IN ('once','day','week','month')),
  invite_only   boolean NOT NULL DEFAULT false,
  tier_bonus    boolean NOT NULL DEFAULT false,
  params        jsonb NOT NULL DEFAULT '{}'::jsonb,
  starts_at     timestamptz NOT NULL DEFAULT now(),
  ends_at       timestamptz,
  sort          int NOT NULL DEFAULT 100,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE reward_users (
  user_id        uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  blocked        boolean NOT NULL DEFAULT false,
  blocked_reason text,
  x_id           text,
  x_username     text,
  x_linked_at    timestamptz,
  last_value_usd6 bigint,
  last_read_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reward_users_tier_idx ON reward_users (last_read_at) WHERE last_value_usd6 > 0;

-- Keyed hashes that outlive the account, so one X or Privy account can't earn twice.
CREATE TABLE reward_identities (
  provider   text NOT NULL CHECK (provider IN ('x', 'login')),
  hash       text NOT NULL,
  user_id    uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, hash)
);
CREATE INDEX reward_identities_user_idx ON reward_identities (user_id);

CREATE TABLE reward_invites (
  campaign_id uuid NOT NULL REFERENCES reward_campaigns (id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, user_id)
);

CREATE TABLE reward_claims (
  id            uuid PRIMARY KEY,
  campaign_id   uuid NOT NULL REFERENCES reward_campaigns (id),
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  action        text NOT NULL DEFAULT 'done',
  ref           text NOT NULL,             -- what was done: a purchase, buy, friend, post or period
  state         text NOT NULL CHECK (state IN ('pending','review','approved','rejected')),
  points        bigint NOT NULL CHECK (points >= 0),
  evidence      jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason        text,
  checks        int NOT NULL DEFAULT 0,
  next_check_at timestamptz,
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  decided_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, user_id, action, ref)
);
CREATE INDEX reward_claims_user_idx ON reward_claims (user_id, created_at DESC);
CREATE INDEX reward_claims_due_idx ON reward_claims (next_check_at) WHERE state = 'pending' AND next_check_at IS NOT NULL;
CREATE INDEX reward_claims_review_idx ON reward_claims (created_at) WHERE state = 'review';

CREATE TABLE reward_holds (
  id            uuid PRIMARY KEY,
  claim_id      uuid NOT NULL UNIQUE REFERENCES reward_claims (id) ON DELETE CASCADE,
  subject_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE, -- whose wallet is read (a friend, for referrals)
  asset_id      text,                       -- buy_keep: this token; otherwise the whole portfolio
  min_raw       numeric(78, 0) NOT NULL,    -- token base units for asset_id, else usd6
  need_seconds  bigint NOT NULL CHECK (need_seconds > 0),
  ok_seconds    bigint NOT NULL DEFAULT 0,
  state         text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','active','below','matured','failed')),
  last_ok_at    timestamptz,
  low_since     timestamptz,
  value_raw     numeric(78, 0),
  checked_at    timestamptz,
  next_check_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reward_holds_due_idx ON reward_holds (next_check_at) WHERE state IN ('waiting','active','below');
CREATE INDEX reward_holds_subject_idx ON reward_holds (subject_id);

CREATE TABLE reward_readings (
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  at          timestamptz NOT NULL DEFAULT now(),
  value_usd6  bigint NOT NULL,
  PRIMARY KEY (user_id, at)
);

CREATE TABLE reward_redemptions (
  id          uuid PRIMARY KEY,
  user_id     uuid REFERENCES users (id) ON DELETE SET NULL,
  points      bigint NOT NULL CHECK (points > 0),
  usd6        bigint NOT NULL CHECK (usd6 > 0),
  to_address  text NOT NULL,
  state       text NOT NULL CHECK (state IN ('review','claimable','sending','claimed','rejected')),
  checks      jsonb NOT NULL DEFAULT '[]'::jsonb,
  tx_hash     text,
  attempts    int NOT NULL DEFAULT 0,
  sent_at     timestamptz,
  error       text,
  reason      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  claimed_at  timestamptz
);
CREATE INDEX reward_redemptions_user_idx ON reward_redemptions (user_id, created_at DESC);
CREATE INDEX reward_redemptions_open_idx ON reward_redemptions (state) WHERE state IN ('review','claimable','sending');

CREATE TABLE reward_ledger (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('earn','adjust','redeem','refund')),
  points        bigint NOT NULL CHECK (points <> 0),
  claim_id      uuid UNIQUE REFERENCES reward_claims (id) ON DELETE CASCADE,
  redemption_id uuid REFERENCES reward_redemptions (id),
  note          text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (redemption_id, kind),
  CHECK ((kind = 'earn') = (claim_id IS NOT NULL)),
  CHECK ((kind IN ('redeem','refund')) = (redemption_id IS NOT NULL)),
  CHECK (CASE kind WHEN 'earn' THEN points > 0 WHEN 'refund' THEN points > 0 WHEN 'redeem' THEN points < 0 ELSE true END)
);
CREATE INDEX reward_ledger_user_idx ON reward_ledger (user_id, id DESC) INCLUDE (points);

-- A point entry is never edited; a mistake is corrected with a new row. (Deletes only cascade from the user.)
CREATE FUNCTION reward_ledger_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'reward_ledger is append-only'; END $$;
CREATE TRIGGER reward_ledger_no_update BEFORE UPDATE ON reward_ledger FOR EACH ROW EXECUTE FUNCTION reward_ledger_frozen();

CREATE TABLE reward_admin_log (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id  text NOT NULL,
  action    text NOT NULL,
  target    text,
  detail    jsonb NOT NULL DEFAULT '{}'::jsonb,
  at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS users_referred_by_idx ON users (referred_by) WHERE referred_by IS NOT NULL;

-- Starter campaigns, all drafts: nothing is live until an admin says so.
INSERT INTO reward_campaigns (id, kind, title, body, points, per_user, per, tier_bonus, params, sort) VALUES
  (gen_random_uuid(), 'x_connect',   'Connect your X account', 'So we can check the X tasks below.', 100, 1, 'once', false, '{}', 10),
  (gen_random_uuid(), 'x_follow',    'Follow Ownback on X', 'Follow our page and stay up to date.', 100, 1, 'once', false, '{"handle":"ownbacktech"}', 20),
  (gen_random_uuid(), 'receipt_add', 'Add receipts', 'Snap or upload a receipt and save it to your jars.', 20, 5, 'week', true, '{}', 30),
  (gen_random_uuid(), 'hold',        'Keep $10 for 14 days', 'Any mix of USDC, stocks and SOL counts.', 1000, 1, 'once', false, '{"minUsd6":"10000000","days":14}', 40),
  (gen_random_uuid(), 'buy_keep',    'Buy and keep', 'Buy $5 or more of any stock and keep it for 7 days.', 50, 5, 'week', true, '{"minUsd6":"5000000","days":7}', 50),
  (gen_random_uuid(), 'referral',    'Invite a friend', 'You earn once they add a receipt and keep $10 for 14 days.', 2000, 10, 'month', false, '{"minUsd6":"10000000","days":14}', 60);

-- Finds the same receipt added twice.
CREATE INDEX IF NOT EXISTS purchases_same_receipt_idx ON purchases (purchased_on, amount_local) WHERE status = 'saved';

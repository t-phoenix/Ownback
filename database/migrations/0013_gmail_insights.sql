-- Gmail invoices, run history, AI credit and spending insights (docs/22, D51 to D53).
-- Money is bigint micro-USDC. No email subject, body, snippet or attachment has a column here on purpose.

ALTER TABLE gmail_connections ADD COLUMN IF NOT EXISTS connected_at timestamptz NOT NULL DEFAULT now();

-- One row per press of "Fetch". The list is the history the user sees.
CREATE TABLE gmail_runs (
  id            uuid PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('first', 'new', 'older')),
  from_at       timestamptz NOT NULL,
  to_at         timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'stopped', 'failed')),
  page_token    text,
  checked       int NOT NULL DEFAULT 0,
  found         int NOT NULL DEFAULT 0,
  error         text,
  lease_until   timestamptz,
  started_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz,
  CHECK (from_at < to_at)
);
CREATE UNIQUE INDEX gmail_runs_one_running ON gmail_runs (user_id) WHERE status = 'running';
CREATE INDEX gmail_runs_user_idx ON gmail_runs (user_id, started_at DESC);

ALTER TABLE gmail_messages
  ADD COLUMN IF NOT EXISTS sent_at       timestamptz,
  ADD COLUMN IF NOT EXISTS sender_name   text,
  ADD COLUMN IF NOT EXISTS sender_ok     boolean,
  ADD COLUMN IF NOT EXISTS doc_type      text CHECK (doc_type IN ('invoice', 'receipt', 'order', 'refund', 'bill', 'renewal')),
  ADD COLUMN IF NOT EXISTS read_state    text NOT NULL DEFAULT 'found' CHECK (read_state IN ('found', 'queued', 'read', 'check', 'failed', 'ignored')),
  ADD COLUMN IF NOT EXISTS check_reason  text,
  ADD COLUMN IF NOT EXISTS category      text,
  ADD COLUMN IF NOT EXISTS pay_status    text CHECK (pay_status IN ('paid', 'due', 'refunded', 'unknown')),
  ADD COLUMN IF NOT EXISTS order_no      text,
  ADD COLUMN IF NOT EXISTS invoice_no    text,
  ADD COLUMN IF NOT EXISTS due_on        date,
  ADD COLUMN IF NOT EXISTS renews_on     date,
  ADD COLUMN IF NOT EXISTS return_by     date,
  ADD COLUMN IF NOT EXISTS facts         jsonb,
  ADD COLUMN IF NOT EXISTS duplicate_of  text,
  ADD COLUMN IF NOT EXISTS read_at       timestamptz,
  ADD COLUMN IF NOT EXISTS found_at      timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS gmail_messages_user_sent_idx ON gmail_messages (user_id, sent_at DESC, message_id);
CREATE INDEX IF NOT EXISTS gmail_messages_user_day_idx ON gmail_messages (user_id, sent_on) WHERE read_state = 'read';

-- AI credit. `reserved` is money promised to a running job; it can never exceed the balance.
CREATE TABLE ai_accounts (
  user_id        uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  balance_usd6   bigint NOT NULL DEFAULT 0,
  reserved_usd6  bigint NOT NULL DEFAULT 0 CHECK (reserved_usd6 >= 0),
  CHECK (balance_usd6 >= reserved_usd6)
);
-- Append-only: the balance always equals the sum of these rows.
CREATE TABLE ai_ledger (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('grant', 'topup', 'fee', 'charge', 'refund')),
  usd6        bigint NOT NULL,
  ref         text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, ref)
);
CREATE INDEX ai_ledger_user_idx ON ai_ledger (user_id, created_at DESC);
-- The primary key is what stops one payment counting twice. Kept without the user after an account is deleted.
CREATE TABLE ai_payments (
  tx_hash     text PRIMARY KEY,
  user_id     uuid REFERENCES users (id) ON DELETE SET NULL,
  usd6        bigint NOT NULL CHECK (usd6 > 0),
  fee_usd6    bigint NOT NULL CHECK (fee_usd6 >= 0),
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- One free grant per Google account, kept as a keyed hash so deleting an account doesn't earn a second one.
CREATE TABLE ai_grants (
  google_hash  text PRIMARY KEY,
  usd6         bigint NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_jobs (
  id            uuid PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('read', 'match', 'explain')),
  status        text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'stopped', 'failed')),
  message_ids   text[] NOT NULL DEFAULT '{}',
  from_on       date,
  to_on         date,
  max_usd6      bigint NOT NULL CHECK (max_usd6 >= 0),
  spent_usd6    bigint NOT NULL DEFAULT 0 CHECK (spent_usd6 >= 0),
  total         int NOT NULL DEFAULT 0,
  done          int NOT NULL DEFAULT 0,
  failed        int NOT NULL DEFAULT 0,
  lease_until   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz,
  CHECK (spent_usd6 <= max_usd6)
);
CREATE UNIQUE INDEX ai_jobs_one_running ON ai_jobs (user_id) WHERE status = 'running';
CREATE INDEX ai_jobs_user_idx ON ai_jobs (user_id, created_at DESC);

-- Real cost of every AI call, including the ones without a purchase.
ALTER TABLE ai_runs
  ADD COLUMN IF NOT EXISTS user_id     uuid REFERENCES users (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS job_id      uuid REFERENCES ai_jobs (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tokens_in   int,
  ADD COLUMN IF NOT EXISTS tokens_out  int,
  ADD COLUMN IF NOT EXISTS cost_usd6   bigint;
CREATE INDEX IF NOT EXISTS ai_runs_purchase_idx ON ai_runs (purchase_id) WHERE purchase_id IS NOT NULL;

CREATE TABLE insight_notes (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  from_on     date NOT NULL,
  to_on       date NOT NULL,
  body        jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX insight_notes_user_idx ON insight_notes (user_id, created_at DESC);

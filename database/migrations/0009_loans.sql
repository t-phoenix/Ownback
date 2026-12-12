-- D49: borrow USDC against xStocks on Jupiter Lend or Kamino. Live amounts always come from the lender;
-- these rows only hold who owns which loan and the book of what was borrowed and repaid (for "interest so far").
CREATE TABLE IF NOT EXISTS loans (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  venue       text NOT NULL CHECK (venue IN ('jupiter', 'kamino')),
  -- Jupiter: vault id ':' position NFT id. Kamino: 'xstocks' (one obligation per wallet per market).
  venue_ref   text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  closed_at   timestamptz,
  UNIQUE (user_id, venue, venue_ref)
);

CREATE TABLE IF NOT EXISTS loan_ops (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  loan_id     uuid REFERENCES loans (id) ON DELETE CASCADE,
  venue       text NOT NULL CHECK (venue IN ('jupiter', 'kamino')),
  kind        text NOT NULL CHECK (kind IN ('open', 'borrow', 'repay', 'add', 'withdraw', 'close')),
  asset_id    text,
  -- Signed: + deposited / borrowed, − withdrawn / repaid. Raw token units / micro-USDC. Filled from the tx when done.
  col_raw     text NOT NULL DEFAULT '0',
  debt_usd6   bigint NOT NULL DEFAULT 0,
  fee_usd6    bigint NOT NULL DEFAULT 0,
  -- Remaining lender steps (Kamino's first loan is deposit, then borrow) and the one being signed.
  steps       jsonb NOT NULL DEFAULT '[]',
  step        int NOT NULL DEFAULT 0,
  status      text NOT NULL CHECK (status IN ('signing', 'sent', 'done', 'failed')),
  msg_hash    text,
  tx_sig      text,
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS loan_ops_user_idx ON loan_ops (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS loan_ops_loan_idx ON loan_ops (loan_id);

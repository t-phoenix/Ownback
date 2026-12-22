-- The X account that automatic reward checks run as (docs/20 § X checks). One row; the tokens are AES-256-GCM sealed with TOKEN_ENC_KEY.
CREATE TABLE reward_x_connection (
  id             int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  x_id           text NOT NULL,
  username       text NOT NULL,
  access_sealed  text NOT NULL,
  refresh_sealed text NOT NULL,
  expires_at     timestamptz NOT NULL,
  connected_at   timestamptz NOT NULL DEFAULT now(),
  broken_at      timestamptz
);

-- D50: who paid Solana gas for a buy swap, what the buyer was charged for it, and Jupiter Ultra's request id (gasless).
ALTER TABLE buy_entries ADD COLUMN IF NOT EXISTS fee_mode text;
ALTER TABLE buy_entries ADD COLUMN IF NOT EXISTS network_fee_usd6 bigint;
ALTER TABLE buy_entries ADD COLUMN IF NOT EXISTS ultra_request_id text;

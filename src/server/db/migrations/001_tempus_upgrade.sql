-- Tempus schema upgrade (pay-by-minute, outbox, task events)
-- Safe to run multiple times (uses IF NOT EXISTS / conditional alters)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- New columns on tasks (skip if already present)
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS task_type TEXT NOT NULL DEFAULT 'text';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS payload JSONB NOT NULL DEFAULT '{}';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS escrow_amount DOUBLE PRECISION;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS rate_usdc_per_min DOUBLE PRECISION DEFAULT 0.01;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS estimated_minutes INT DEFAULT 1;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS max_minutes INT DEFAULT 5;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS billed_minutes DOUBLE PRECISION;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS final_amount DOUBLE PRECISION;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS refund_amount DOUBLE PRECISION;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS refund_tx_id TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS payer_address TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS callback_url TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;

-- Migrate legacy `amount` column → escrow_amount
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'tasks' AND column_name = 'amount'
  ) THEN
    UPDATE tasks SET escrow_amount = amount WHERE escrow_amount IS NULL;
  END IF;
  UPDATE tasks SET escrow_amount = 0.05 WHERE escrow_amount IS NULL;
END $$;

-- Expand status check (drop old constraint if exists, add new)
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
  CHECK (status IN (
    'pending_payment', 'paid', 'claimed', 'completing',
    'completed', 'expired', 'refunded'
  ));

CREATE TABLE IF NOT EXISTS payout_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES tasks(id),
    to_address TEXT NOT NULL,
    amount DOUBLE PRECISION NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('payout', 'refund')),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'sent', 'confirmed', 'failed')),
    tx_id TEXT,
    attempts INT NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS task_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES tasks(id),
    from_status TEXT,
    to_status TEXT NOT NULL,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending
    ON payout_outbox (status, created_at)
    WHERE status IN ('pending', 'failed');

CREATE INDEX IF NOT EXISTS idx_task_events_task_id
    ON task_events (task_id, created_at);

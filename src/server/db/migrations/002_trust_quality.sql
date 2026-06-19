-- Phase 1: Trust & quality (gold tasks, reputation, consensus, disputes)

-- Gold task columns
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS is_gold BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS gold_answer TEXT;

-- Consensus
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS consensus_required INT NOT NULL DEFAULT 1;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS claims_count INT NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS submissions_count INT NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS consensus_answer TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS consensus_reached BOOLEAN;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS dispute_reason TEXT;

-- Review / hold window (seconds; 0 = instant payout)
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS review_window_seconds INT NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS review_expires_at TIMESTAMPTZ;

-- Worker reputation extensions
ALTER TABLE workers ADD COLUMN IF NOT EXISTS accuracy_score DOUBLE PRECISION DEFAULT 0.9;
ALTER TABLE workers ADD COLUMN IF NOT EXISTS gold_correct INT NOT NULL DEFAULT 0;
ALTER TABLE workers ADD COLUMN IF NOT EXISTS gold_total INT NOT NULL DEFAULT 0;
ALTER TABLE workers ADD COLUMN IF NOT EXISTS probation BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE workers ADD COLUMN IF NOT EXISTS signature_verified BOOLEAN NOT NULL DEFAULT FALSE;

-- Multi-worker claims for consensus mode
CREATE TABLE IF NOT EXISTS task_claims (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    worker_address TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'claimed'
        CHECK (status IN ('claimed', 'completing', 'completed', 'disputed', 'pending_review')),
    worker_answer TEXT,
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    final_amount DOUBLE PRECISION,
    billed_seconds DOUBLE PRECISION,
    UNIQUE (task_id, worker_address)
);

CREATE INDEX IF NOT EXISTS idx_task_claims_task_id ON task_claims (task_id);
CREATE INDEX IF NOT EXISTS idx_task_claims_worker ON task_claims (worker_address);

-- Per-worker gold injection counter
CREATE TABLE IF NOT EXISTS worker_queue_stats (
    worker_address TEXT PRIMARY KEY,
    tasks_served INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Expand task status constraint
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
  CHECK (status IN (
    'pending_payment', 'paid', 'claimed', 'completing',
    'pending_review', 'completed', 'expired', 'refunded', 'disputed'
  ));

-- Outbox: schedule delayed payouts for review window
ALTER TABLE payout_outbox ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
ALTER TABLE payout_outbox ADD COLUMN IF NOT EXISTS claim_id UUID REFERENCES task_claims(id);

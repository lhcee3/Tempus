-- Tempus database schema (full)
-- Run in Neon SQL editor. Existing deployments: run migrations/001_tempus_upgrade.sql

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    description TEXT NOT NULL,
    task_type TEXT NOT NULL DEFAULT 'text'
        CHECK (task_type IN ('text', 'image_label', 'captcha', 'verify_photo')),
    payload JSONB NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending_payment'
        CHECK (status IN (
            'pending_payment', 'paid', 'claimed', 'completing',
            'completed', 'expired', 'refunded'
        )),
    payment_tx_id TEXT,
    escrow_amount DOUBLE PRECISION NOT NULL DEFAULT 0.05,
    rate_usdc_per_min DOUBLE PRECISION NOT NULL DEFAULT 0.01,
    estimated_minutes INT NOT NULL DEFAULT 1,
    max_minutes INT NOT NULL DEFAULT 5,
    billed_minutes DOUBLE PRECISION,
    final_amount DOUBLE PRECISION,
    refund_amount DOUBLE PRECISION,
    refund_tx_id TEXT,
    payment_note TEXT UNIQUE,
    payer_address TEXT,
    callback_url TEXT,
    worker_address TEXT,
    worker_answer TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    claimed_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + interval '10 minutes')
);

CREATE INDEX IF NOT EXISTS idx_tasks_status_paid
    ON tasks (status, created_at)
    WHERE status = 'paid';

CREATE INDEX IF NOT EXISTS idx_tasks_status_claimed_claimtime
    ON tasks (status, claimed_at)
    WHERE status = 'claimed';

CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_payment_tx_id
    ON tasks (payment_tx_id)
    WHERE payment_tx_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS workers (
    address TEXT PRIMARY KEY,
    tasks_completed INT DEFAULT 0,
    total_earned DOUBLE PRECISION DEFAULT 0,
    reputation_score DOUBLE PRECISION DEFAULT 0.0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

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

CREATE INDEX IF NOT EXISTS idx_outbox_pending
    ON payout_outbox (status, created_at)
    WHERE status IN ('pending', 'failed');

CREATE TABLE IF NOT EXISTS task_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES tasks(id),
    from_status TEXT,
    to_status TEXT NOT NULL,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_task_events_task_id
    ON task_events (task_id, created_at);

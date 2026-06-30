-- Phases 3–6: batch tasks, metrics, abuse flags, dead letters, rate limits

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS batch_id UUID;

CREATE INDEX IF NOT EXISTS idx_tasks_batch_id
    ON tasks (batch_id)
    WHERE batch_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pickup_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES tasks(id),
    pickup_seconds DOUBLE PRECISION NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pickup_events_created
    ON pickup_events (created_at DESC);

CREATE TABLE IF NOT EXISTS abuse_flags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind TEXT NOT NULL CHECK (kind IN ('payer_is_worker', 'wallet_cluster', 'manual_review')),
    task_id UUID REFERENCES tasks(id),
    payer_address TEXT,
    worker_address TEXT,
    details JSONB NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'reviewed', 'dismissed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_abuse_flags_open
    ON abuse_flags (status, created_at DESC)
    WHERE status = 'open';

CREATE TABLE IF NOT EXISTS dead_letters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    outbox_id UUID REFERENCES payout_outbox(id),
    task_id UUID REFERENCES tasks(id),
    kind TEXT NOT NULL,
    to_address TEXT NOT NULL,
    amount DOUBLE PRECISION NOT NULL,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
    bucket_key TEXT PRIMARY KEY,
    count INT NOT NULL DEFAULT 0,
    window_start TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS webhook_nonces (
    nonce TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_nonces_created
    ON webhook_nonces (created_at);

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS batch_payment_tx_id TEXT;
CREATE INDEX IF NOT EXISTS idx_tasks_batch_payment_tx_id
    ON tasks (batch_payment_tx_id)
    WHERE batch_payment_tx_id IS NOT NULL;

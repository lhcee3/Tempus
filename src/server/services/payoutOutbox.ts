import type { sql as SqlType } from "@/server/db";
import * as algorand from "@/server/services/algorand";

type Sql = typeof SqlType;

export type OutboxEntry = {
  id: string;
  task_id: string;
  to_address: string;
  amount: number;
  kind: "payout" | "refund";
  status: string;
  tx_id: string | null;
  attempts: number;
  scheduled_at: string | null;
  claim_id: string | null;
};

const MAX_ATTEMPTS = 5;

export async function enqueueOutbox(
  sql: Sql,
  entry: {
    taskId: string;
    toAddress: string;
    amount: number;
    kind: "payout" | "refund";
    scheduledAt?: Date;
    claimId?: string;
  },
): Promise<string> {
  const rows = (await sql`
    INSERT INTO payout_outbox (
      task_id, to_address, amount, kind, status, scheduled_at, claim_id
    )
    VALUES (
      ${entry.taskId},
      ${entry.toAddress},
      ${entry.amount},
      ${entry.kind},
      'pending',
      ${entry.scheduledAt?.toISOString() ?? null},
      ${entry.claimId ?? null}
    )
    RETURNING id
  `) as { id: string }[];

  return rows[0].id;
}

export async function cancelPendingPayoutsForTask(sql: Sql, taskId: string) {
  await sql`
    UPDATE payout_outbox
    SET status = 'failed', last_error = 'cancelled_by_dispute'
    WHERE task_id = ${taskId}
      AND kind = 'payout'
      AND status IN ('pending', 'failed')
  `;
}

export async function processOutbox(sql: Sql): Promise<{
  processed: number;
  failed: number;
  skipped: number;
}> {
  const pending = (await sql`
    SELECT id, task_id, to_address, amount, kind, status, tx_id, attempts,
           scheduled_at, claim_id
    FROM payout_outbox
    WHERE status IN ('pending', 'failed')
      AND attempts < ${MAX_ATTEMPTS}
      AND (scheduled_at IS NULL OR scheduled_at <= NOW())
    ORDER BY created_at ASC
    LIMIT 10
  `) as OutboxEntry[];

  let processed = 0;
  let failed = 0;
  const skipped = 0;

  for (const entry of pending) {
    if (entry.amount <= 0) {
      await sql`
        UPDATE payout_outbox SET status = 'confirmed' WHERE id = ${entry.id}
      `;
      processed++;
      continue;
    }

    try {
      const txId = await algorand.sendPayout(
        entry.to_address,
        entry.amount,
        `${entry.kind}:${entry.task_id}`,
      );

      await sql`
        UPDATE payout_outbox
        SET status = 'confirmed', tx_id = ${txId}, attempts = attempts + 1
        WHERE id = ${entry.id}
      `;

      if (entry.kind === "payout") {
        await sql`
          UPDATE tasks
          SET status = 'completed'
          WHERE id = ${entry.task_id}
            AND status IN ('completing', 'pending_review')
        `;
        if (entry.claim_id) {
          await sql`
            UPDATE task_claims SET status = 'completed' WHERE id = ${entry.claim_id}
          `;
        }
      }

      if (entry.kind === "refund") {
        await sql`
          UPDATE tasks
          SET refund_tx_id = ${txId}, status = 'refunded'
          WHERE id = ${entry.task_id}
        `;
      }

      processed++;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown payout error";

      const nextAttempts = entry.attempts + 1;

      await sql`
        UPDATE payout_outbox
        SET status = 'failed', attempts = ${nextAttempts}, last_error = ${message}
        WHERE id = ${entry.id}
      `;

      if (nextAttempts >= MAX_ATTEMPTS) {
        await sql`
          INSERT INTO dead_letters (outbox_id, task_id, kind, to_address, amount, last_error)
          VALUES (
            ${entry.id},
            ${entry.task_id},
            ${entry.kind},
            ${entry.to_address},
            ${entry.amount},
            ${message}
          )
        `;
      }

      failed++;
    }
  }

  return { processed, failed, skipped };
}

/** Schedule or send payout — defers when scheduledAt is in the future */
export async function sendOrEnqueue(
  sql: Sql,
  entry: {
    taskId: string;
    toAddress: string;
    amount: number;
    kind: "payout" | "refund";
    scheduledAt?: Date;
    claimId?: string;
  },
): Promise<{ txId?: string; outboxId?: string; scheduled?: boolean }> {
  if (entry.amount <= 0) {
    return {};
  }

  const defer =
    entry.scheduledAt !== undefined &&
    entry.scheduledAt.getTime() > Date.now();

  if (defer) {
    const outboxId = await enqueueOutbox(sql, entry);
    return { outboxId, scheduled: true };
  }

  try {
    const txId = await algorand.sendPayout(
      entry.toAddress,
      entry.amount,
      `${entry.kind}:${entry.taskId}`,
    );

    await sql`
      INSERT INTO payout_outbox (
        task_id, to_address, amount, kind, status, tx_id, claim_id
      )
      VALUES (
        ${entry.taskId},
        ${entry.toAddress},
        ${entry.amount},
        ${entry.kind},
        'confirmed',
        ${txId},
        ${entry.claimId ?? null}
      )
    `;

    return { txId };
  } catch {
    const outboxId = await enqueueOutbox(sql, entry);
    return { outboxId };
  }
}

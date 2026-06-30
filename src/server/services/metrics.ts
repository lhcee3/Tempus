import type { sql as SqlType } from "@/server/db";
import { RATE_USDC_PER_MIN } from "@/utils/constants";
import { getSurgeMultiplier } from "@/server/services/pricing";

type Sql = typeof SqlType;

export async function recordPickupEvent(
  sql: Sql,
  taskId: string,
  createdAt: string,
) {
  const pickupSeconds =
    (Date.now() - new Date(createdAt).getTime()) / 1000;
  await sql`
    INSERT INTO pickup_events (task_id, pickup_seconds)
    VALUES (${taskId}, ${pickupSeconds})
  `;
}

export async function getAvgPickupSeconds(sql: Sql): Promise<number | null> {
  const rows = (await sql`
    SELECT AVG(pickup_seconds)::float AS avg_pickup
    FROM pickup_events
    WHERE created_at > NOW() - INTERVAL '5 minutes'
  `) as { avg_pickup: number | null }[];

  return rows[0]?.avg_pickup ?? null;
}

export async function getActiveWorkerCount(sql: Sql): Promise<number> {
  const rows = (await sql`
    SELECT COUNT(DISTINCT worker_address)::int AS n
    FROM tasks
    WHERE status IN ('claimed', 'completing', 'pending_review')
      AND worker_address IS NOT NULL
      AND claimed_at > NOW() - INTERVAL '10 minutes'
  `) as { n: number }[];
  return rows[0]?.n ?? 0;
}

export async function getTasksCompletedToday(sql: Sql): Promise<number> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS n
    FROM tasks
    WHERE status = 'completed'
      AND completed_at >= date_trunc('day', NOW())
  `) as { n: number }[];
  return rows[0]?.n ?? 0;
}

export async function getDeadLetterCount(sql: Sql): Promise<number> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS n FROM dead_letters
    WHERE created_at > NOW() - INTERVAL '24 hours'
  `) as { n: number }[];
  return rows[0]?.n ?? 0;
}

export async function getPlatformStatus(sql: Sql) {
  const [
    surgeMultiplier,
    avgPickupSeconds,
    activeWorkers,
    paidQueueDepth,
    completedToday,
    deadLetters24h,
    openFlags,
  ] = await Promise.all([
    getSurgeMultiplier(sql),
    getAvgPickupSeconds(sql),
    getActiveWorkerCount(sql),
    getPaidQueueDepth(sql),
    getTasksCompletedToday(sql),
    getDeadLetterCount(sql),
    getOpenFlagCount(sql),
  ]);

  const effectiveRate =
    Math.round(RATE_USDC_PER_MIN * surgeMultiplier * 1_000_000) / 1_000_000;

  return {
    status: deadLetters24h > 0 ? "degraded" : "operational",
    surgeMultiplier,
    effectiveRateUsdcPerMin: effectiveRate,
    paidQueueDepth,
    avgPickupSeconds,
    activeWorkers,
    tasksCompletedToday: completedToday,
    deadLetters24h,
    openAbuseFlags: openFlags,
    timestamp: Date.now(),
  };
}

async function getPaidQueueDepth(sql: Sql): Promise<number> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS n
    FROM tasks WHERE status = 'paid' AND is_gold = FALSE
  `) as { n: number }[];
  return rows[0]?.n ?? 0;
}

async function getOpenFlagCount(sql: Sql): Promise<number> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS n FROM abuse_flags WHERE status = 'open'
  `) as { n: number }[];
  return rows[0]?.n ?? 0;
}

export async function getPayerSpend(
  sql: Sql,
  payerAddress: string,
  days = 30,
) {
  const rows = (await sql`
    SELECT
      task_type,
      COUNT(*)::int AS task_count,
      COALESCE(SUM(final_amount), 0)::float AS total_spent,
      COALESCE(SUM(refund_amount), 0)::float AS total_refunded
    FROM tasks
    WHERE payer_address = ${payerAddress}
      AND status IN ('completed', 'pending_review', 'disputed', 'refunded')
      AND created_at > NOW() - (${days} || ' days')::interval
    GROUP BY task_type
    ORDER BY task_type
  `) as Array<{
    task_type: string;
    task_count: number;
    total_spent: number;
    total_refunded: number;
  }>;

  const totals = rows.reduce(
    (acc, row) => ({
      taskCount: acc.taskCount + row.task_count,
      spent: acc.spent + row.total_spent,
      refunded: acc.refunded + row.total_refunded,
    }),
    { taskCount: 0, spent: 0, refunded: 0 },
  );

  return {
    payerAddress,
    periodDays: days,
    ...totals,
    netSpent: Math.round((totals.spent - totals.refunded) * 1_000_000) / 1_000_000,
    byTaskType: rows,
  };
}

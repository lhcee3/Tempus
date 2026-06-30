import type { sql as SqlType } from "@/server/db";
import { pickGoldTaskSeed } from "@/server/domain/goldTasks";
import type { TaskPayload, TaskType } from "@/server/domain/types";
import { GOLD_INJECTION_INTERVAL } from "@/utils/constants";
import { isProbationOnly, ensureWorker } from "@/server/services/workerReputation";

type Sql = typeof SqlType;

/** Create an invisible gold spot-check task (platform-funded, no agent payer) */
export async function createGoldTask(sql: Sql) {
  const seed = pickGoldTaskSeed();
  const taskId = crypto.randomUUID();

  await sql`
    INSERT INTO tasks (
      id, description, task_type, payload, status, payment_note,
      escrow_amount, rate_usdc_per_min, estimated_minutes, max_minutes,
      is_gold, gold_answer, payer_address, consensus_required
    )
    VALUES (
      ${taskId},
      ${seed.description},
      ${seed.taskType},
      ${JSON.stringify(seed.payload)}::jsonb,
      'paid',
      ${taskId},
      0,
      0,
      1,
      1,
      TRUE,
      ${seed.goldAnswer},
      NULL,
      1
    )
  `;

  return taskId;
}

export async function shouldInjectGold(sql: Sql, workerAddress: string): Promise<boolean> {
  const rows = (await sql`
    INSERT INTO worker_queue_stats (worker_address, tasks_served)
    VALUES (${workerAddress}, 1)
    ON CONFLICT (worker_address)
    DO UPDATE SET
      tasks_served = worker_queue_stats.tasks_served + 1,
      updated_at = NOW()
    RETURNING tasks_served
  `) as { tasks_served: number }[];

  const served = rows[0]?.tasks_served ?? 1;
  return served % GOLD_INJECTION_INTERVAL === 0;
}

export type QueueTask = {
  id: string;
  description: string;
  task_type: TaskType;
  payload: TaskPayload;
  escrow_amount: number;
  rate_usdc_per_min: number;
  max_minutes: number;
  estimated_minutes: number;
  created_at: string;
  consensus_required: number;
  is_gold: boolean;
};

export async function getQueueForWorker(
  sql: Sql,
  workerAddress: string,
  taskTypes?: string[],
): Promise<QueueTask[]> {
  const worker = await ensureWorker(sql, workerAddress);
  const probation = isProbationOnly(worker);

  if (probation) {
    const goldId = await createGoldTask(sql);
    const gold = (await sql`
      SELECT id, description, task_type, payload, escrow_amount,
             rate_usdc_per_min, max_minutes, estimated_minutes, created_at,
             consensus_required, is_gold
      FROM tasks WHERE id = ${goldId}
    `) as QueueTask[];
    return gold.map(parsePayload);
  }

  const real = (await sql`
    SELECT id, description, task_type, payload, escrow_amount,
           rate_usdc_per_min, max_minutes, estimated_minutes, created_at,
           consensus_required, is_gold
    FROM tasks
    WHERE status = 'paid'
      AND is_gold = FALSE
      AND payer_address IS NOT NULL
      AND (consensus_required = 1 OR claims_count < consensus_required)
    ORDER BY created_at ASC
    LIMIT 20
  `) as QueueTask[];

  const filtered =
    taskTypes && taskTypes.length > 0
      ? real.filter((t) => taskTypes.includes(t.task_type))
      : real;

  const tasks = filtered.map(parsePayload);

  if (await shouldInjectGold(sql, workerAddress)) {
    const goldId = await createGoldTask(sql);
    const gold = (await sql`
      SELECT id, description, task_type, payload, escrow_amount,
             rate_usdc_per_min, max_minutes, estimated_minutes, created_at,
             consensus_required, is_gold
      FROM tasks WHERE id = ${goldId}
    `) as QueueTask[];
    if (gold[0]) {
      tasks.unshift(parsePayload(gold[0]));
    }
  }

  return tasks;
}

function parsePayload(t: QueueTask): QueueTask & { maxEarnings?: number } {
  const parsed =
    typeof t.payload === "string"
      ? (JSON.parse(t.payload as unknown as string) as TaskPayload)
      : t.payload;
  return {
    ...t,
    payload: parsed,
    maxEarnings: t.escrow_amount / Math.max(1, (t as QueueTask & { consensus_required?: number }).consensus_required ?? 1),
  };
}

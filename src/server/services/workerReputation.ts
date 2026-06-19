import type { sql as SqlType } from "@/server/db";
import { gradeGoldAnswer } from "@/server/domain/goldTasks";
import { MIN_ACCURACY_THRESHOLD, REPUTATION_PRIOR_WEIGHT } from "@/utils/constants";

type Sql = typeof SqlType;

export type WorkerRow = {
  address: string;
  accuracy_score: number;
  gold_correct: number;
  gold_total: number;
  probation: boolean;
  tasks_completed: number;
  total_earned: number;
};

/** Bayesian rolling accuracy: prior 0.9 with weight 5 */
export function computeAccuracyScore(goldCorrect: number, goldTotal: number): number {
  const priorCorrect = 0.9 * REPUTATION_PRIOR_WEIGHT;
  const score = (goldCorrect + priorCorrect) / (goldTotal + REPUTATION_PRIOR_WEIGHT);
  return Math.round(score * 1000) / 1000;
}

export async function ensureWorker(sql: Sql, address: string): Promise<WorkerRow> {
  await sql`
    INSERT INTO workers (address, accuracy_score)
    VALUES (${address}, 0.9)
    ON CONFLICT (address) DO NOTHING
  `;

  const rows = (await sql`
    SELECT address, accuracy_score, gold_correct, gold_total, probation,
           tasks_completed, total_earned
    FROM workers WHERE address = ${address}
  `) as WorkerRow[];

  return rows[0];
}

export async function recordGoldResult(
  sql: Sql,
  workerAddress: string,
  submitted: string,
  expected: string,
): Promise<{ correct: boolean; accuracyScore: number; probation: boolean }> {
  const correct = gradeGoldAnswer(submitted, expected);
  const worker = await ensureWorker(sql, workerAddress);

  const goldCorrect = worker.gold_correct + (correct ? 1 : 0);
  const goldTotal = worker.gold_total + 1;
  const accuracyScore = computeAccuracyScore(goldCorrect, goldTotal);
  const probation = accuracyScore < MIN_ACCURACY_THRESHOLD;

  await sql`
    UPDATE workers
    SET
      gold_correct = ${goldCorrect},
      gold_total = ${goldTotal},
      accuracy_score = ${accuracyScore},
      probation = ${probation},
      reputation_score = ${accuracyScore}
    WHERE address = ${workerAddress}
  `;

  return { correct, accuracyScore, probation };
}

export async function penalizeWorkerOnDispute(sql: Sql, workerAddress: string) {
  const worker = await ensureWorker(sql, workerAddress);
  const goldCorrect = Math.max(0, worker.gold_correct - 2);
  const goldTotal = worker.gold_total + 1;
  const accuracyScore = computeAccuracyScore(goldCorrect, goldTotal);
  const probation = true;

  await sql`
    UPDATE workers
    SET
      gold_correct = ${goldCorrect},
      gold_total = ${goldTotal},
      accuracy_score = ${accuracyScore},
      probation = ${probation},
      reputation_score = ${accuracyScore}
    WHERE address = ${workerAddress}
  `;
}

export async function canClaimPaidTasks(
  sql: Sql,
  workerAddress: string,
): Promise<{ allowed: boolean; probation: boolean; accuracyScore: number }> {
  const worker = await ensureWorker(sql, workerAddress);
  return {
    allowed: !worker.probation,
    probation: worker.probation,
    accuracyScore: worker.accuracy_score,
  };
}

export function isProbationOnly(worker: WorkerRow): boolean {
  return worker.probation || worker.accuracy_score < MIN_ACCURACY_THRESHOLD;
}

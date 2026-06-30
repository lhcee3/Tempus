/** Valid 58-character testnet-style addresses for unit tests */
export const WORKER_A =
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5HFKQ";
export const WORKER_B =
  "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBY5HFKQ";

import type { TaskRow } from "@/server/domain/types";
import { DEFAULT_MAX_MINUTES, RATE_USDC_PER_MIN } from "@/utils/constants";

type Task = TaskRow;

function defaultTask(partial: Partial<Task> & Pick<Task, "id" | "description">): Task {
  return {
    task_type: "text",
    payload: {},
    status: "pending_payment",
    payment_tx_id: null,
    escrow_amount: DEFAULT_MAX_MINUTES * RATE_USDC_PER_MIN,
    rate_usdc_per_min: RATE_USDC_PER_MIN,
    estimated_minutes: 1,
    max_minutes: DEFAULT_MAX_MINUTES,
    billed_minutes: null,
    final_amount: null,
    refund_amount: null,
    refund_tx_id: null,
    payment_note: partial.id,
    payer_address: "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCY5HFKQ",
    callback_url: null,
    worker_address: null,
    worker_answer: null,
    is_gold: false,
    gold_answer: null,
    consensus_required: 1,
    claims_count: 0,
    submissions_count: 0,
    consensus_answer: null,
    consensus_reached: null,
    review_window_seconds: 0,
    review_expires_at: null,
    dispute_reason: null,
    created_at: new Date().toISOString(),
    claimed_at: null,
    started_at: null,
    completed_at: null,
    expires_at: new Date(Date.now() + 600_000).toISOString(),
    ...partial,
  };
}

export function createMockDb() {
  const tasks = new Map<string, Task>();
  const paymentTxIds = new Set<string>();
  const workers = new Map<string, {
    address: string;
    accuracy_score: number;
    gold_correct: number;
    gold_total: number;
    probation: boolean;
    tasks_completed: number;
    total_earned: number;
    signature_verified: boolean;
  }>();

  function sql(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<unknown[]> {
    const query = strings.join(" ").replace(/\s+/g, " ").trim().toLowerCase();

    if (query.startsWith("insert into tasks")) {
      const id = values[0] as string;
      const description = values[1] as string;
      const escrow = (values[6] as number) ?? 0.05;
      tasks.set(
        id,
        defaultTask({
          id,
          description,
          escrow_amount: escrow,
          payment_note: id,
        }),
      );
      return Promise.resolve([]);
    }

    if (query.includes("insert into task_events")) return Promise.resolve([]);
    if (query.includes("insert into payout_outbox")) return Promise.resolve([{ id: "outbox-1" }]);
    if (query.includes("insert into pickup_events")) return Promise.resolve([]);
    if (query.includes("insert into abuse_flags")) return Promise.resolve([]);
    if (query.includes("insert into rate_limit_buckets")) return Promise.resolve([]);
    if (query.includes("update rate_limit_buckets")) return Promise.resolve([]);
    if (query.includes("from rate_limit_buckets")) return Promise.resolve([]);
    if (query.includes("insert into workers")) {
      const address = values[0] as string;
      if (!workers.has(address)) {
        workers.set(address, {
          address,
          accuracy_score: 0.9,
          gold_correct: 0,
          gold_total: 0,
          probation: false,
          tasks_completed: 0,
          total_earned: 0,
          signature_verified: true,
        });
      }
      return Promise.resolve([]);
    }
    if (query.includes("insert into task_claims")) return Promise.resolve([{ id: "claim-1", claimed_at: new Date().toISOString(), started_at: new Date().toISOString() }]);
    if (query.includes("insert into worker_queue_stats")) return Promise.resolve([{ tasks_served: 1 }]);

    if (query.includes("select *") && query.includes("from tasks")) {
      const task = tasks.get(values[0] as string);
      return Promise.resolve(task ? [task] : []);
    }

    if (query.includes("update tasks") && query.includes("payment_tx_id") && query.includes("status = 'paid'")) {
      const [txId, taskId] = values as [string, string];
      if (paymentTxIds.has(txId)) return Promise.reject(new Error("unique violation"));
      const task = tasks.get(taskId);
      if (!task || task.status !== "pending_payment") return Promise.resolve([]);
      paymentTxIds.add(txId);
      task.status = "paid";
      task.payment_tx_id = txId;
      return Promise.resolve([]);
    }

    if (query.includes("update tasks") && query.includes("status = 'claimed'")) {
      const [workerAddress, taskId] = values as [string, string];
      const task = tasks.get(taskId);
      if (!task || task.status !== "paid") return Promise.resolve([]);
      const now = new Date().toISOString();
      task.status = "claimed";
      task.worker_address = workerAddress;
      task.claimed_at = now;
      task.started_at = now;
      task.claims_count = 1;
      return Promise.resolve([{ id: task.id, claimed_at: now, started_at: now }]);
    }

    if (query.includes("update tasks") && query.includes("worker_answer")) {
      const taskId = values[values.length - 1] as string;
      const task = tasks.get(taskId);
      if (task) {
        task.status = values[0] as Task["status"];
        task.worker_answer = values[1] as string;
      }
      return Promise.resolve([]);
    }

    if (query.includes("update tasks") && query.includes("status = 'completed'")) {
      const task = tasks.get(values[0] as string);
      if (task) task.status = "completed";
      return Promise.resolve([]);
    }

    if (query.includes("select") && query.includes("signature_verified")) {
      return Promise.resolve([{ signature_verified: true }]);
    }

    if (query.includes("from workers where address")) {
      const address = values[0] as string;
      if (!workers.has(address)) {
        workers.set(address, {
          address,
          accuracy_score: 0.9,
          gold_correct: 0,
          gold_total: 0,
          probation: false,
          tasks_completed: 0,
          total_earned: 0,
          signature_verified: true,
        });
      }
      const worker = workers.get(address)!;
      if (query.includes("signature_verified")) {
        return Promise.resolve([{ signature_verified: worker.signature_verified }]);
      }
      return Promise.resolve([worker]);
    }

    if (query.includes("update workers")) {
      return Promise.resolve([]);
    }

    if (query.includes("from task_claims")) return Promise.resolve([]);

    return Promise.resolve([]);
  }

  return { sql, tasks };
}

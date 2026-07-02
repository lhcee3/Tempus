import type { sql as SqlType } from "@/server/db";
import { TRPCError } from "@trpc/server";
import { computeConsensus } from "@/server/domain/consensus";
import {
  computeBilledMinutes,
  computeBilledSeconds,
  computeFinalAmount,
  computeFinalAmountFromSeconds,
  computeRefundAmount,
  resolveBillingDefaults,
} from "@/server/domain/billing";
import { assertTransition } from "@/server/domain/taskStateMachine";
import type {
  CreateTaskInput,
  TaskClaimRow,
  TaskPayload,
  TaskRow,
} from "@/server/domain/types";
import { env } from "@/server/env";
import * as algorand from "@/server/services/algorand";
import {
  cancelPendingPayoutsForTask,
  sendOrEnqueue,
} from "@/server/services/payoutOutbox";
import { getQueueForWorker } from "@/server/services/queueService";
import { displayAnswer, parseAndValidateAnswer } from "@/server/domain/answerSchemas";
import {
  flagPayerIsWorker,
  flagWalletCluster,
} from "@/server/services/collusion";
import {
  moderateTaskContent,
  recordModerationRejection,
} from "@/server/services/moderation";
import { recordPickupEvent } from "@/server/services/metrics";
import { getSurgeMultiplier } from "@/server/services/pricing";
import { sendTaskWebhook } from "@/server/services/webhook";
import {
  canClaimPaidTasks,
  penalizeWorkerOnDispute,
  recordGoldResult,
} from "@/server/services/workerReputation";

type Sql = typeof SqlType;

async function logEvent(
  sql: Sql,
  taskId: string,
  fromStatus: string | null,
  toStatus: string,
  metadata: Record<string, unknown> = {},
) {
  await sql`
    INSERT INTO task_events (task_id, from_status, to_status, metadata)
    VALUES (
      ${taskId},
      ${fromStatus},
      ${toStatus},
      ${JSON.stringify(metadata)}::jsonb
    )
  `;
}

function perWorkerEscrowCap(task: TaskRow): number {
  return task.escrow_amount / Math.max(1, task.consensus_required);
}

export class TaskService {
  constructor(private sql: Sql) {}

  async createTask(input: CreateTaskInput, batchId?: string) {
    const moderation = moderateTaskContent({
      description: input.description,
      imageUrl: input.payload?.imageUrl,
    });
    if (!moderation.allowed) {
      await recordModerationRejection(
        this.sql,
        moderation.reason,
        input.payerAddress,
      );
      throw new TRPCError({
        code: "UNPROCESSABLE_CONTENT",
        message: moderation.reason,
      });
    }

    const taskId = crypto.randomUUID();
    const billing = resolveBillingDefaults(input);
    const surge = await getSurgeMultiplier(this.sql);
    const effectiveRate =
      Math.round(billing.ratePerMin * surge * 1_000_000) / 1_000_000;
    const escrowAmount =
      Math.round(
        billing.perWorkerEscrow * billing.consensusRequired * surge * 1_000_000,
      ) / 1_000_000;
    const payload = input.payload as TaskPayload;
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    try {
      await this.sql`
        INSERT INTO tasks (
          id, description, task_type, payload, status, payment_note,
          escrow_amount, rate_usdc_per_min, estimated_minutes, max_minutes,
          payer_address, callback_url, expires_at,
          consensus_required, review_window_seconds, batch_id
        )
        VALUES (
          ${taskId},
          ${input.description},
          ${input.taskType},
          ${JSON.stringify(payload)}::jsonb,
          'pending_payment',
          ${taskId},
          ${escrowAmount},
          ${effectiveRate},
          ${billing.estimatedMinutes},
          ${billing.maxMinutes},
          ${input.payerAddress ?? null},
          ${input.callbackUrl ?? null},
          ${expiresAt},
          ${billing.consensusRequired},
          ${input.reviewWindowSeconds ?? 0},
          ${batchId ?? null}
        )
      `;
      await logEvent(this.sql, taskId, null, "pending_payment", {
        taskType: input.taskType,
        escrowAmount,
        surgeMultiplier: surge,
        consensusRequired: billing.consensusRequired,
      });
    } catch {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to create task",
      });
    }

    return {
      taskId,
      ...billing,
      escrowAmount,
      ratePerMin: effectiveRate,
      surgeMultiplier: surge,
      note: taskId,
      platformAddress: env.PLATFORM_ADDRESS,
      network: env.ALGORAND_NETWORK,
      usdcAssetId: algorand.getUsdcAssetId(),
      reviewWindowSeconds: input.reviewWindowSeconds ?? 0,
      expiresAt,
      refundPolicy:
        "Full escrow refunded to payerAddress if no worker claims before expiresAt",
    };
  }

  async verifyPayment(taskId: string, txId: string) {
    const task = await this.getTaskOrThrow(taskId);

    if (task.status !== "pending_payment") {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Task is not awaiting payment (status: ${task.status})`,
      });
    }

    const isValid = await algorand.verifyPayment(
      txId,
      task.id,
      task.escrow_amount,
    );

    if (!isValid) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message:
          "Payment verification failed. Check escrow amount, asset, receiver, note, and confirmation.",
      });
    }

    assertTransition(task.status, "paid");

    try {
      await this.sql`
        UPDATE tasks
        SET status = 'paid', payment_tx_id = ${txId}
        WHERE id = ${taskId} AND status = 'pending_payment'
      `;
      await logEvent(this.sql, taskId, "pending_payment", "paid", { txId });
    } catch {
      throw new TRPCError({
        code: "CONFLICT",
        message: "This transaction ID has already been used for another task",
      });
    }

    return { status: "paid" as const, taskId };
  }

  async getResult(taskId: string) {
    const task = await this.getTaskOrThrow(taskId);

    const claims = (await this.sql`
      SELECT id, task_id, worker_address, status, worker_answer,
             claimed_at, started_at, completed_at, final_amount, billed_seconds
      FROM task_claims WHERE task_id = ${taskId}
    `) as TaskClaimRow[];

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { gold_answer: _ga, ...safeTask } = task;
    return {
      ...safeTask,
      consensus: task.consensus_reached ?? undefined,
      consensusAnswer: task.consensus_answer,
      submissions: claims.map((c) => ({
        workerAddress: c.worker_address,
        answer: c.worker_answer,
      })),
      refunded: task.status === "refunded",
    };
  }

  /**
   * Public result for agent-facing API — strips internal/sensitive fields.
   */
  async getPublicResult(taskId: string) {
    const result = await this.getResult(taskId);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { payment_tx_id: _ptx, batch_payment_tx_id: _bptx, payer_address: _pa, worker_address: _wa, worker_answer: _wa2, is_gold: _ig, ...safe } = result as Record<string, unknown>;
    return safe;
  }

  async getPaidTasks(workerAddress: string, taskTypes?: string[]) {
    const tasks = await getQueueForWorker(this.sql, workerAddress, taskTypes);
    return tasks.map((t) => ({
      ...t,
      maxEarnings: t.escrow_amount / Math.max(1, t.consensus_required ?? 1),
    }));
  }

  async claimTask(taskId: string, workerAddress: string) {
    const task = await this.getTaskOrThrow(taskId);

    if (task.is_gold) {
      return this.claimGoldTask(task, workerAddress);
    }

    await this.requireVerifiedWorker(workerAddress);

    const eligibility = await canClaimPaidTasks(this.sql, workerAddress);
    if (!eligibility.allowed) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message:
          "Worker is on probation — complete gold spot-check tasks to restore accuracy",
      });
    }

    if (task.status !== "paid") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Task is not available for claiming",
      });
    }

    if (task.consensus_required > 1) {
      return this.claimConsensusTask(task, workerAddress);
    }

    const rows = (await this.sql`
      UPDATE tasks
      SET
        status = 'claimed',
        worker_address = ${workerAddress},
        claimed_at = NOW(),
        started_at = NOW(),
        claims_count = 1
      WHERE id = ${taskId} AND status = 'paid'
      RETURNING id, claimed_at, started_at
    `) as { id: string; claimed_at: string; started_at: string }[];

    if (rows.length === 0) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Task already claimed",
      });
    }

    await this.sql`
      INSERT INTO workers (address) VALUES (${workerAddress})
      ON CONFLICT (address) DO NOTHING
    `;

    await logEvent(this.sql, taskId, "paid", "claimed", { workerAddress });

    if (task.payer_address) {
      await flagPayerIsWorker(
        this.sql,
        taskId,
        task.payer_address,
        workerAddress,
      );
      await flagWalletCluster(this.sql, task.payer_address, workerAddress);
    }

    await recordPickupEvent(this.sql, taskId, task.created_at);

    return {
      success: true as const,
      claimedAt: rows[0].claimed_at,
      startedAt: rows[0].started_at,
    };
  }

  private async claimGoldTask(task: TaskRow, workerAddress: string) {
    const existing = (await this.sql`
      SELECT id FROM task_claims
      WHERE task_id = ${task.id} AND worker_address = ${workerAddress}
    `) as { id: string }[];

    if (existing.length > 0) {
      throw new TRPCError({ code: "CONFLICT", message: "Already claimed" });
    }

    const rows = (await this.sql`
      INSERT INTO task_claims (task_id, worker_address, status)
      VALUES (${task.id}, ${workerAddress}, 'claimed')
      RETURNING id, claimed_at, started_at
    `) as { id: string; claimed_at: string; started_at: string }[];

    await this.sql`
      INSERT INTO workers (address) VALUES (${workerAddress})
      ON CONFLICT (address) DO NOTHING
    `;

    return {
      success: true as const,
      claimedAt: rows[0].claimed_at,
      startedAt: rows[0].started_at,
    };
  }

  private async claimConsensusTask(task: TaskRow, workerAddress: string) {
    if (task.claims_count >= task.consensus_required) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "All consensus slots are filled",
      });
    }

    try {
      await this.sql`
        INSERT INTO task_claims (task_id, worker_address, status)
        VALUES (${task.id}, ${workerAddress}, 'claimed')
      `;
    } catch {
      throw new TRPCError({
        code: "CONFLICT",
        message: "You already claimed this task",
      });
    }

    const updated = (await this.sql`
      UPDATE tasks
      SET claims_count = claims_count + 1
      WHERE id = ${task.id}
      RETURNING claims_count, consensus_required
    `) as { claims_count: number; consensus_required: number }[];

    const row = updated[0];
    if (row.claims_count >= row.consensus_required) {
      await this.sql`
        UPDATE tasks SET status = 'claimed' WHERE id = ${task.id}
      `;
      await logEvent(this.sql, task.id, "paid", "claimed", {
        consensusFilled: true,
      });
    }

    await this.sql`
      INSERT INTO workers (address) VALUES (${workerAddress})
      ON CONFLICT (address) DO NOTHING
    `;

    return { success: true as const, slot: row.claims_count };
  }

  async submitAnswer(taskId: string, workerAddress: string, answer: unknown) {
    const task = await this.getTaskOrThrow(taskId);

    const validated = parseAndValidateAnswer(task.task_type, answer);
    if (!validated.ok) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Invalid answer: ${validated.error}`,
      });
    }

    const storedAnswer = validated.stored;

    if (task.is_gold) {
      return this.submitGoldAnswer(task, workerAddress, storedAnswer);
    }

    if (task.consensus_required > 1) {
      return this.submitConsensusAnswer(task, workerAddress, storedAnswer);
    }

    return this.submitSingleAnswer(task, workerAddress, storedAnswer);
  }

  private async submitGoldAnswer(
    task: TaskRow,
    workerAddress: string,
    answer: string,
  ) {
    const claims = (await this.sql`
      SELECT id FROM task_claims
      WHERE task_id = ${task.id}
        AND worker_address = ${workerAddress}
        AND status = 'claimed'
    `) as { id: string }[];

    if (claims.length === 0) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Claim this gold task before submitting",
      });
    }

    const grade = await recordGoldResult(
      this.sql,
      workerAddress,
      answer,
      task.gold_answer ?? "",
    );

    await this.sql`
      UPDATE task_claims
      SET status = 'completed', worker_answer = ${answer}, completed_at = NOW()
      WHERE task_id = ${task.id} AND worker_address = ${workerAddress}
    `;

    await this.sql`
      UPDATE tasks
      SET status = 'completed', worker_answer = ${answer}, completed_at = NOW()
      WHERE id = ${task.id}
    `;

    return {
      status: "completed" as const,
      goldTask: true,
      correct: grade.correct,
      accuracyScore: grade.accuracyScore,
      probation: grade.probation,
      finalAmount: 0,
      billedMinutes: 0,
      refundAmount: 0,
    };
  }

  private async submitSingleAnswer(
    task: TaskRow,
    workerAddress: string,
    answer: string,
  ) {
    if (task.status !== "claimed") {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Task is not claimed (status: ${task.status})`,
      });
    }

    if (task.worker_address !== workerAddress) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Only the claiming worker can submit",
      });
    }

    return this.finalizeSubmission(task, workerAddress, answer, null);
  }

  private async submitConsensusAnswer(
    task: TaskRow,
    workerAddress: string,
    answer: string,
  ) {
    const claims = (await this.sql`
      SELECT id FROM task_claims
      WHERE task_id = ${task.id}
        AND worker_address = ${workerAddress}
        AND status = 'claimed'
    `) as { id: string }[];

    if (claims.length === 0) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "You must claim this task before submitting",
      });
    }

    const claimId = claims[0].id;
    const result = await this.finalizeSubmission(
      task,
      workerAddress,
      answer,
      claimId,
    );

    await this.sql`
      UPDATE tasks SET submissions_count = submissions_count + 1
      WHERE id = ${task.id}
    `;

    const updated = await this.getTaskOrThrow(task.id);
    if (updated.submissions_count >= updated.consensus_required) {
      await this.resolveConsensus(updated);
    }

    return result;
  }

  private async finalizeSubmission(
    task: TaskRow,
    workerAddress: string,
    answer: string,
    claimId: string | null,
  ) {
    const startedAt = new Date(task.started_at ?? task.claimed_at ?? Date.now());
    const completedAt = new Date();
    const billedSeconds = computeBilledSeconds(
      startedAt,
      completedAt,
      task.max_minutes,
    );
    const billedMinutes = Math.round((billedSeconds / 60) * 100) / 100;
    let finalAmount = computeFinalAmountFromSeconds(
      billedSeconds,
      task.rate_usdc_per_min,
    );
    const cap = perWorkerEscrowCap(task);
    finalAmount = Math.min(finalAmount, cap);

    const reviewWindow = task.review_window_seconds ?? 0;
    const nextStatus =
      reviewWindow > 0 ? ("pending_review" as const) : ("completing" as const);

    assertTransition(
      task.status === "paid" ? "claimed" : task.status,
      nextStatus,
    );

    const reviewExpiresAt =
      reviewWindow > 0
        ? new Date(completedAt.getTime() + reviewWindow * 1000)
        : null;

    await this.sql`
      UPDATE tasks
      SET
        status = ${nextStatus},
        worker_answer = ${answer},
        completed_at = ${completedAt.toISOString()},
        billed_minutes = ${billedMinutes},
        final_amount = ${finalAmount},
        review_expires_at = ${reviewExpiresAt?.toISOString() ?? null}
      WHERE id = ${task.id}
    `;

    if (claimId) {
      await this.sql`
        UPDATE task_claims
        SET
          status = ${nextStatus},
          worker_answer = ${answer},
          completed_at = ${completedAt.toISOString()},
          final_amount = ${finalAmount},
          billed_seconds = ${billedMinutes * 60}
        WHERE id = ${claimId}
      `;
    }

    await logEvent(this.sql, task.id, task.status, nextStatus, {
      billedMinutes,
      finalAmount,
      reviewWindow,
    });

    const payoutScheduledAt = reviewExpiresAt ?? undefined;
    const payout = await sendOrEnqueue(this.sql, {
      taskId: task.id,
      toAddress: workerAddress,
      amount: finalAmount,
      kind: "payout",
      scheduledAt: payoutScheduledAt,
      claimId: claimId ?? undefined,
    });

    if (payout.txId && reviewWindow === 0) {
      await this.sql`
        UPDATE tasks SET status = 'completed' WHERE id = ${task.id}
      `;
      await logEvent(this.sql, task.id, "completing", "completed", {
        payoutTxId: payout.txId,
      });
    }

    await this.sql`
      UPDATE workers
      SET tasks_completed = tasks_completed + 1,
          total_earned = total_earned + ${finalAmount}
      WHERE address = ${workerAddress}
    `;

    let refundAmount = 0;
    let refundTxId: string | undefined;

    if (task.consensus_required === 1 && !claimId) {
      refundAmount = computeRefundAmount(task.escrow_amount, finalAmount);
      if (refundAmount > 0 && task.payer_address) {
        const refund = await sendOrEnqueue(this.sql, {
          taskId: task.id,
          toAddress: task.payer_address,
          amount: refundAmount,
          kind: "refund",
        });
        refundTxId = refund.txId;
        await this.sql`
          UPDATE tasks SET refund_amount = ${refundAmount} WHERE id = ${task.id}
        `;
      }
    }

    if (
      task.callback_url &&
      reviewWindow === 0 &&
      task.consensus_required === 1
    ) {
      void sendTaskWebhook(this.sql, task.callback_url, {
        taskId: task.id,
        status: "completed",
        answer: displayAnswer(answer, task.task_type),
        billedMinutes,
        finalAmount,
        refundAmount,
        payoutTxId: payout.txId,
        refundTxId,
        completedAt: completedAt.toISOString(),
      });
    }

    return {
      status:
        payout.txId || reviewWindow > 0
          ? reviewWindow > 0
            ? ("pending_review" as const)
            : ("completed" as const)
          : ("completing" as const),
      billedMinutes,
      finalAmount,
      refundAmount,
      payoutTxId: payout.txId,
      refundTxId,
      reviewExpiresAt: reviewExpiresAt?.toISOString(),
    };
  }

  private async resolveConsensus(task: TaskRow) {
    const claims = (await this.sql`
      SELECT worker_address, worker_answer FROM task_claims
      WHERE task_id = ${task.id} AND worker_answer IS NOT NULL
    `) as { worker_address: string; worker_answer: string }[];

    const result = computeConsensus(
      claims.map((c) => ({
        workerAddress: c.worker_address,
        answer: c.worker_answer,
      })),
      task.task_type,
    );

    if (result.reached && result.majorityAnswer) {
      await this.sql`
        UPDATE tasks
        SET
          consensus_reached = TRUE,
          consensus_answer = ${result.majorityAnswer},
          worker_answer = ${result.majorityAnswer},
          status = 'completed'
        WHERE id = ${task.id}
      `;

      if (task.callback_url) {
        void sendTaskWebhook(this.sql, task.callback_url, {
          taskId: task.id,
          status: "completed",
          answer: result.majorityAnswer,
          billedMinutes: 0,
          finalAmount: 0,
          refundAmount: 0,
          completedAt: new Date().toISOString(),
          consensus: true,
        } as Parameters<typeof sendTaskWebhook>[2] & { consensus?: boolean });
      }
    } else {
      await this.sql`
        UPDATE tasks
        SET
          consensus_reached = FALSE,
          status = 'disputed',
          worker_answer = ${JSON.stringify(result.submissions)}
        WHERE id = ${task.id}
      `;

      if (task.callback_url) {
        void sendTaskWebhook(this.sql, task.callback_url, {
          taskId: task.id,
          status: "completed",
          answer: JSON.stringify(result.submissions),
          billedMinutes: 0,
          finalAmount: 0,
          refundAmount: 0,
          completedAt: new Date().toISOString(),
          consensus: false,
        } as Parameters<typeof sendTaskWebhook>[2] & { consensus?: boolean });
      }
    }
  }

  async verifyBatchPayment(batchId: string, txId: string) {
    const tasks = (await this.sql`
      SELECT id, escrow_amount, status FROM tasks
      WHERE batch_id = ${batchId} AND status = 'pending_payment'
    `) as { id: string; escrow_amount: number; status: string }[];

    if (tasks.length === 0) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "No pending tasks for batch",
      });
    }

    const totalEscrow = tasks.reduce((sum, t) => sum + t.escrow_amount, 0);
    const isValid = await algorand.verifyPayment(txId, batchId, totalEscrow);
    if (!isValid) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Batch payment verification failed",
      });
    }

    for (const task of tasks) {
      await this.sql`
        UPDATE tasks
        SET status = 'paid', batch_payment_tx_id = ${txId}
        WHERE id = ${task.id} AND status = 'pending_payment'
      `;
      await logEvent(this.sql, task.id, "pending_payment", "paid", {
        txId,
        batchId,
      });
    }

    return { status: "paid" as const, batchId, taskIds: tasks.map((t) => t.id) };
  }

  async waitForTerminalState(taskId: string, timeoutMs: number) {
    const deadline = Date.now() + timeoutMs;
    const terminal = new Set([
      "completed",
      "expired",
      "refunded",
      "disputed",
    ]);

    while (Date.now() < deadline) {
      const task = await this.getResult(taskId);
      if (terminal.has(task.status)) {
        return task;
      }
      await new Promise((r) => setTimeout(r, 2_000));
    }

    throw new TRPCError({
      code: "TIMEOUT",
      message: "Task did not reach terminal state before timeout",
    });
  }

  private async requireVerifiedWorker(workerAddress: string) {
    const rows = (await this.sql`
      SELECT signature_verified FROM workers WHERE address = ${workerAddress}
    `) as { signature_verified: boolean }[];

    if (!rows[0]?.signature_verified) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message:
          "Connect Pera Wallet and verify ownership before claiming paid tasks",
      });
    }
  }

  async disputeTask(taskId: string, reason: string) {
    const task = await this.getTaskOrThrow(taskId);

    if (task.status !== "pending_review") {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Only tasks in pending_review can be disputed",
      });
    }

    await cancelPendingPayoutsForTask(this.sql, taskId);

    const workerAddress = task.worker_address;
    if (workerAddress) {
      await penalizeWorkerOnDispute(this.sql, workerAddress);
    }

    const refundAmount = task.final_amount ?? 0;
    let refundTxId: string | undefined;

    if (task.payer_address && refundAmount > 0) {
      const refund = await sendOrEnqueue(this.sql, {
        taskId,
        toAddress: task.payer_address,
        amount: refundAmount,
        kind: "refund",
      });
      refundTxId = refund.txId;
    }

    await this.sql`
      UPDATE tasks
      SET status = 'disputed', dispute_reason = ${reason},
          refund_amount = ${refundAmount}
      WHERE id = ${taskId}
    `;

    await logEvent(this.sql, taskId, "pending_review", "disputed", {
      reason,
      refundTxId,
    });

    return {
      status: "disputed" as const,
      refundAmount,
      refundTxId,
    };
  }

  private async getTaskOrThrow(taskId: string): Promise<TaskRow> {
    const rows = (await this.sql`
      SELECT * FROM tasks WHERE id = ${taskId}
    `) as TaskRow[];

    const task = rows[0];
    if (!task) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Task not found" });
    }

    return {
      ...task,
      payload:
        typeof task.payload === "string"
          ? JSON.parse(task.payload as unknown as string)
          : task.payload,
      is_gold: task.is_gold ?? false,
      consensus_required: task.consensus_required ?? 1,
      claims_count: task.claims_count ?? 0,
      submissions_count: task.submissions_count ?? 0,
      review_window_seconds: task.review_window_seconds ?? 0,
    };
  }
}

export function createTaskService(sql: Sql) {
  return new TaskService(sql);
}

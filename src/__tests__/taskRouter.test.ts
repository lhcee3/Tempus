import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { appRouter } from "@/server/api/root";
import * as algorand from "@/server/services/algorand";
import * as payoutOutbox from "@/server/services/payoutOutbox";
import * as queueService from "@/server/services/queueService";
import { RATE_USDC_PER_MIN } from "@/utils/constants";
import { createMockDb, WORKER_A, WORKER_B } from "@/__tests__/helpers/mockDb";

describe("taskRouter", () => {
  let sql: ReturnType<typeof createMockDb>["sql"];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorand.verifyPayment).mockResolvedValue(true);
    vi.mocked(payoutOutbox.sendOrEnqueue).mockResolvedValue({
      txId: "PAYOUT_TX_123",
    });
    vi.mocked(queueService.getQueueForWorker).mockResolvedValue([]);
    ({ sql } = createMockDb());
  });

  function caller() {
    return appRouter.createCaller({ sql });
  }

  it("create returns payment instructions with escrow", async () => {
    const result = await caller().task.create({
      description: "What is 2+2?",
    });

    expect(result.escrowAmount).toBeGreaterThan(0);
    expect(result.note).toBe(result.taskId);
    expect(result.ratePerMin).toBe(RATE_USDC_PER_MIN);
  });

  it("verifyPayment marks task as paid", async () => {
    const created = await caller().task.create({ description: "Test task" });
    await caller().task.verifyPayment({
      taskId: created.taskId,
      txId: "TX_ABC123",
    });

    const task = await caller().task.getResult({ taskId: created.taskId });
    expect(task.status).toBe("paid");
  });

  it("claim succeeds on paid task; second claim fails", async () => {
    const created = await caller().task.create({ description: "Claim me" });
    await caller().task.verifyPayment({
      taskId: created.taskId,
      txId: "TX_CLAIM",
    });

    await caller().task.claim({
      taskId: created.taskId,
      workerAddress: WORKER_A,
    });

    await expect(
      caller().task.claim({
        taskId: created.taskId,
        workerAddress: WORKER_B,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("submit completes task and triggers payout", async () => {
    const created = await caller().task.create({ description: "Solve this" });
    await caller().task.verifyPayment({
      taskId: created.taskId,
      txId: "TX_SUBMIT",
    });
    await caller().task.claim({
      taskId: created.taskId,
      workerAddress: WORKER_A,
    });

    const result = await caller().task.submit({
      taskId: created.taskId,
      workerAddress: WORKER_A,
      answer: "42",
    });

    expect(result.finalAmount).toBeGreaterThan(0);
    expect(result.payoutTxId).toBe("PAYOUT_TX_123");
    expect(payoutOutbox.sendOrEnqueue).toHaveBeenCalled();
  });

  it("getPaid requires workerAddress and delegates to queue", async () => {
    vi.mocked(queueService.getQueueForWorker).mockResolvedValue([
      {
        id: "task-1",
        description: "Test",
        task_type: "text",
        payload: {},
        escrow_amount: 0.05,
        rate_usdc_per_min: 0.01,
        max_minutes: 5,
        estimated_minutes: 1,
        created_at: new Date().toISOString(),
        consensus_required: 1,
        is_gold: false,
      },
    ]);

    const paid = await caller().task.getPaid({ workerAddress: WORKER_A });
    expect(paid).toHaveLength(1);
    expect(queueService.getQueueForWorker).toHaveBeenCalledWith(
      sql,
      WORKER_A,
      undefined,
    );
  });
});

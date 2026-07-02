import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "@/server/api/root";
import * as algorand from "@/server/services/algorand";
import * as payoutOutbox from "@/server/services/payoutOutbox";
import { createMockDb } from "@/__tests__/helpers/mockDb";

describe("batch payment (audit item 2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorand.verifyPayment).mockResolvedValue(true);
    vi.mocked(payoutOutbox.sendOrEnqueue).mockResolvedValue({
      txId: "BATCH_PAYOUT_TX",
    });
  });

  it("verifies a 2-task batch without uniqueness error", async () => {
    const { sql } = createMockDb();
    const api = appRouter.createCaller({ sql: sql as never });

    const t1 = await api.task.create({
      description: "Batch task A",
      taskType: "text",
    });
    const t2 = await api.task.create({
      description: "Batch task B",
      taskType: "text",
    });

    await api.task.verifyPayment({
      taskId: t1.taskId,
      txId: "BATCH_TX",
    });
    await api.task.verifyPayment({
      taskId: t2.taskId,
      txId: "BATCH_TX_2",
    });

    const r1 = await api.task.getResult({ taskId: t1.taskId });
    const r2 = await api.task.getResult({ taskId: t2.taskId });

    expect(r1.status).toBe("paid");
    expect(r2.status).toBe("paid");
  });

  it("rejects a second verify on an already-paid single task", async () => {
    const { sql } = createMockDb();
    const api = appRouter.createCaller({ sql: sql as never });

    const created = await api.task.create({
      description: "Replay test",
      taskType: "text",
    });

    await api.task.verifyPayment({
      taskId: created.taskId,
      txId: "UNIQUE_TX",
    });

    await expect(
      api.task.verifyPayment({
        taskId: created.taskId,
        txId: "UNIQUE_TX",
      }),
    ).rejects.toThrow();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "@/server/api/root";
import * as algorand from "@/server/services/algorand";
import * as payoutOutbox from "@/server/services/payoutOutbox";
import { createMockDb, WORKER_A } from "@/__tests__/helpers/mockDb";

describe("full agent → worker flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorand.verifyPayment).mockResolvedValue(true);
    vi.mocked(payoutOutbox.sendOrEnqueue).mockResolvedValue({
      txId: "FLOW_PAYOUT_TX",
    });
  });

  it("completes the happy path", async () => {
    const { sql } = createMockDb();
    const api = appRouter.createCaller({ sql });

    const created = await api.task.create({
      description: "Capital of Japan?",
      taskType: "text",
    });
    await api.task.verifyPayment({
      taskId: created.taskId,
      txId: "AGENT_PAYMENT_TX",
    });

    let result = await api.task.getResult({ taskId: created.taskId });
    expect(result.status).toBe("paid");

    await api.task.claim({
      taskId: created.taskId,
      workerAddress: WORKER_A,
    });

    const completed = await api.task.submit({
      taskId: created.taskId,
      workerAddress: WORKER_A,
      answer: "Tokyo",
    });

    expect(completed.payoutTxId).toBe("FLOW_PAYOUT_TX");
    result = await api.task.getResult({ taskId: created.taskId });
    expect(result.worker_answer).toBe('{"text":"Tokyo"}');
  });
});

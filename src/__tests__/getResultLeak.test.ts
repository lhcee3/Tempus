import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "@/server/api/root";
import * as algorand from "@/server/services/algorand";
import { createMockDb } from "@/__tests__/helpers/mockDb";
import { createTaskService } from "@/server/services/taskService";

describe("getResult gold_answer leak (audit item 5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorand.verifyPayment).mockResolvedValue(true);
  });

  it("does not include gold_answer in public result", async () => {
    const { sql, tasks } = createMockDb();
    const api = appRouter.createCaller({ sql: sql as never });

    const created = await api.task.create({
      description: "Gold leak test",
      taskType: "text",
    });

    const task = tasks.get(created.taskId);
    if (task) {
      task.is_gold = true;
      task.gold_answer = "SECRET_GOLD_ANSWER";
    }

    const result = await api.task.getResult({ taskId: created.taskId });
    // TS doesn't know gold_answer since getResult destructures it out
    // We verify it's absent by checking it's not in the object keys
    expect(Object.prototype.hasOwnProperty.call(result, "gold_answer")).toBe(false);
  });

  it("getPublicResult strips payment_tx_id", async () => {
    const { sql } = createMockDb();
    const service = createTaskService(sql as never);

    const created = await service.createTask({
      description: "Payment leak test",
      taskType: "text",
      payload: {},
      estimatedMinutes: 1,
      maxMinutes: 5,
    } as never);

    // The getPublicResult method should strip sensitive fields
    const pub = await service.getPublicResult(created.taskId);
    expect(Object.prototype.hasOwnProperty.call(pub, "gold_answer")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(pub, "payment_tx_id")).toBe(false);
  });
});

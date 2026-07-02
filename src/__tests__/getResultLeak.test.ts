import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "@/server/api/root";
import * as algorand from "@/server/services/algorand";
import { createMockDb } from "@/__tests__/helpers/mockDb";

describe("getResult gold_answer leak (audit item 5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorand.verifyPayment).mockResolvedValue(true);
  });

  it("does not include gold_answer in result", async () => {
    const { sql, tasks } = createMockDb();
    const api = appRouter.createCaller({ sql });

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
    expect(result.gold_answer).toBeUndefined();
  });
});

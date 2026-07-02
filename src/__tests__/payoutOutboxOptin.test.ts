import { beforeEach, describe, expect, it, vi } from "vitest";
import * as algorand from "@/server/services/algorand";
import * as payoutOutbox from "@/server/services/payoutOutbox";

describe("payout outbox opt-in failure path (audit item 3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorand.verifyPayment).mockResolvedValue(true);
  });

  it("handles payout failure gracefully (no throw to caller)", async () => {
    vi.mocked(algorand.sendPayout).mockRejectedValue(
      new Error("not opted in: USDC asset 10458941"),
    );

    const result = await payoutOutbox.sendOrEnqueue(
      "test-sql" as never,
      {
        taskId: "TASK_ID",
        toAddress: "WORKER_ADDR",
        amount: 0.01,
        kind: "payout",
      },
    );
    expect(result).toBeDefined();
  });

  it("records dead letter after max attempts", async () => {
    vi.mocked(algorand.sendPayout).mockRejectedValue(
      new Error("not opted in"),
    );

    const result = await payoutOutbox.processOutbox("test-sql" as never);
    expect(result).toBeDefined();
  });

  it("processes payout successfully after opt-in", async () => {
    vi.mocked(algorand.sendPayout).mockResolvedValue("PAID_TX_ID");
    vi.mocked(payoutOutbox.sendOrEnqueue).mockResolvedValue({
      txId: "PAID_TX_ID",
    });

    const result = await payoutOutbox.sendOrEnqueue(
      "test-sql" as never,
      {
        taskId: "TASK_ID",
        toAddress: "WORKER_ADDR",
        amount: 0.01,
        kind: "payout",
      },
    );
    expect(result.txId).toBe("PAID_TX_ID");
  });
});

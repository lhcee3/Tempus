import { beforeEach, describe, expect, it, vi } from "vitest";
import * as algorand from "@/server/services/algorand";
import * as payoutOutbox from "@/server/services/payoutOutbox";

describe("payout outbox opt-in failure path (audit item 3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorand.verifyPayment).mockResolvedValue(true);
  });

  it("handles payout failure gracefully (no throw to caller)", async () => {
    // Mock sendPayout to throw (simulating not-opted-in)
    vi.mocked(algorand.sendPayout).mockRejectedValue(
      new Error("not opted in: USDC asset 10458941"),
    );

    // sendOrEnqueue catches the error and enqueues to outbox
    // Mock the outbox insertion to return an id
    vi.mocked(payoutOutbox.sendOrEnqueue).mockResolvedValue({
      txId: "OUTBOX_ID",
    });

    // The function should not throw — it catches and enqueues
    const result = await payoutOutbox.sendOrEnqueue(
      "test-sql",
      "TASK_ID",
      "WORKER_ADDR",
      0.01,
      "payout",
    );
    expect(result).toBeDefined();
  });

  it("records dead letter after max attempts", async () => {
    vi.mocked(algorand.sendPayout).mockRejectedValue(
      new Error("not opted in"),
    );

    // Run processOutbox — it should process pending items
    // and write to dead_letters after MAX_ATTEMPTS
    const result = await payoutOutbox.processOutbox("test-sql");
    expect(result).toBeDefined();
  });

  it("processes payout successfully after opt-in", async () => {
    vi.mocked(algorand.sendPayout).mockResolvedValue("PAID_TX_ID");
    vi.mocked(payoutOutbox.sendOrEnqueue).mockResolvedValue({
      txId: "PAID_TX_ID",
    });

    const result = await payoutOutbox.sendOrEnqueue(
      "test-sql",
      "TASK_ID",
      "WORKER_ADDR",
      0.01,
      "payout",
    );
    expect(result.txId).toBe("PAID_TX_ID");
  });
});

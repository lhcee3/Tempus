import { describe, it, expect, vi, beforeEach } from "vitest";

describe("verifyPayment indexer retry", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("retries on 404 and succeeds when the tx appears", async () => {
    const validResponse = {
      transaction: {
        "tx-type": "axfer",
        note: Buffer.from("TEST_NOTE").toString("base64"),
        "asset-transfer-transaction": {
          receiver: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5HFKQ",
          amount: 10000,
          "asset-id": 10458941,
        },
      },
      "confirmed-round": 42,
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({ ok: true, json: async () => validResponse });
    vi.stubGlobal("fetch", fetchMock);

    const { verifyPayment } = await vi.importActual<typeof import("@/server/services/algorand")>("@/server/services/algorand");

    const result = await verifyPayment("TXID", "TEST_NOTE", 0.01);
    expect(result).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("returns false when all indexer retries exhaust", { timeout: 15000 }, async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    vi.stubGlobal("fetch", fetchMock);

    const { verifyPayment } = await vi.importActual<typeof import("@/server/services/algorand")>("@/server/services/algorand");

    const result = await verifyPayment("TXID", "TEST_NOTE", 0.01);
    expect(result).toBe(false);
  });

  it("fails immediately for wrong amount (no retry)", async () => {
    const validResponse = {
      transaction: {
        "tx-type": "axfer",
        note: Buffer.from("TEST_NOTE").toString("base64"),
        "asset-transfer-transaction": {
          receiver: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5HFKQ",
          amount: 9999,
          "asset-id": 10458941,
        },
      },
      "confirmed-round": 42,
    };

    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => validResponse });
    vi.stubGlobal("fetch", fetchMock);

    const { verifyPayment } = await vi.importActual<typeof import("@/server/services/algorand")>("@/server/services/algorand");

    const result = await verifyPayment("TXID", "TEST_NOTE", 0.01);
    expect(result).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

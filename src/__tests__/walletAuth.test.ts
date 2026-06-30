import { describe, expect, it } from "vitest";
import { buildWorkerAuthMessage } from "@/utils/peraWallet";
import { verifyWorkerSignature } from "@/server/services/walletAuth";

describe("walletAuth", () => {
  it("rejects expired timestamps", () => {
    const address = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5HFKQ";
    const old = Date.now() - 10 * 60 * 1000;
    expect(
      verifyWorkerSignature({
        address,
        timestamp: old,
        signatureBase64: "abc",
      }),
    ).toBe(false);
  });

  it("builds deterministic auth messages", () => {
    const msg = buildWorkerAuthMessage("ADDR", 12345);
    expect(msg).toContain("ADDR");
    expect(msg).toContain("12345");
  });
});

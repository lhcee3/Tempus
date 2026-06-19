import { describe, expect, it } from "vitest";
import { computeConsensus } from "@/server/domain/consensus";

describe("computeConsensus", () => {
  it("returns majority when 2 of 3 agree", () => {
    const result = computeConsensus(
      [
        { workerAddress: "A", answer: "Stop" },
        { workerAddress: "B", answer: "Stop" },
        { workerAddress: "C", answer: "Yield" },
      ],
      "image_label",
    );
    expect(result.reached).toBe(true);
    expect(result.majorityAnswer).toBe("stop");
  });

  it("returns no consensus on 1-1 split with 2 workers", () => {
    const result = computeConsensus(
      [
        { workerAddress: "A", answer: "Yes" },
        { workerAddress: "B", answer: "No" },
      ],
      "verify_photo",
    );
    expect(result.reached).toBe(false);
    expect(result.majorityAnswer).toBeNull();
  });

  it("normalizes verify_photo booleans", () => {
    const result = computeConsensus(
      [
        { workerAddress: "A", answer: "true" },
        { workerAddress: "B", answer: "yes" },
      ],
      "verify_photo",
    );
    expect(result.reached).toBe(true);
    expect(result.majorityAnswer).toBe("yes");
  });
});

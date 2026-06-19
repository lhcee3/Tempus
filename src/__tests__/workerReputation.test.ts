import { describe, expect, it } from "vitest";
import { computeAccuracyScore } from "@/server/services/workerReputation";

describe("workerReputation", () => {
  it("starts near 0.9 with no gold tasks (Bayesian prior)", () => {
    expect(computeAccuracyScore(0, 0)).toBeCloseTo(0.9, 2);
  });

  it("increases with correct gold answers", () => {
    expect(computeAccuracyScore(5, 5)).toBeGreaterThan(0.9);
  });

  it("decreases with wrong answers", () => {
    const score = computeAccuracyScore(1, 5);
    expect(score).toBeLessThan(0.9);
    expect(score).toBeGreaterThan(0.2);
  });

  it("single wrong answer does not tank new worker below 0.5", () => {
    expect(computeAccuracyScore(0, 1)).toBeGreaterThan(0.5);
  });
});

import { describe, expect, it } from "vitest";
import {
  computeBilledSeconds,
  computeFinalAmountFromSeconds,
} from "@/server/domain/billing";

describe("per-second billing", () => {
  it("bills minimum 15 seconds", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const end = new Date("2026-01-01T00:00:05Z");
    expect(computeBilledSeconds(start, end, 5)).toBe(15);
  });

  it("bills actual seconds above minimum", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const end = new Date("2026-01-01T00:00:30Z");
    expect(computeBilledSeconds(start, end, 5)).toBe(30);
  });

  it("computes sub-cent amounts for short tasks", () => {
    const amount = computeFinalAmountFromSeconds(15, 0.01);
    expect(amount).toBeCloseTo(0.0025, 4);
  });
});

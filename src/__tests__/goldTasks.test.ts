import { describe, expect, it } from "vitest";
import { gradeGoldAnswer, normalizeAnswer } from "@/server/domain/goldTasks";

describe("goldTasks", () => {
  it("grades exact matches", () => {
    expect(gradeGoldAnswer("Paris", "Paris")).toBe(true);
    expect(gradeGoldAnswer("  paris  ", "Paris")).toBe(true);
  });

  it("grades boolean aliases for verify_photo", () => {
    expect(gradeGoldAnswer("yes", "yes")).toBe(true);
    expect(gradeGoldAnswer("true", "yes")).toBe(true);
    expect(gradeGoldAnswer("no", "no")).toBe(true);
    expect(gradeGoldAnswer("false", "no")).toBe(true);
  });

  it("rejects wrong answers", () => {
    expect(gradeGoldAnswer("London", "Paris")).toBe(false);
  });

  it("normalizes whitespace", () => {
    expect(normalizeAnswer("  Hello   World ")).toBe("hello world");
  });
});

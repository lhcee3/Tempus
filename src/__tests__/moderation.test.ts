import { describe, expect, it } from "vitest";
import { moderateTaskContent } from "@/server/services/moderation";

describe("moderation", () => {
  it("allows normal descriptions", () => {
    expect(moderateTaskContent({ description: "Label this image" }).allowed).toBe(
      true,
    );
  });

  it("blocks flagged keywords", () => {
    const result = moderateTaskContent({
      description: "Please verify this hitman listing",
    });
    expect(result.allowed).toBe(false);
  });
});

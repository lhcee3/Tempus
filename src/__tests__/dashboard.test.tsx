import { describe, expect, it } from "vitest";
import { ALGORAND_ADDRESS_REGEX } from "@/utils/constants";

/**
 * Dashboard logic tests (no React render — keeps setup simple for new contributors).
 * Full UI tests can be added later with @testing-library/react.
 */
describe("dashboard worker address validation", () => {
  it("accepts a 58-character base32 address", () => {
    const address =
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5HFKQ";
    expect(ALGORAND_ADDRESS_REGEX.test(address)).toBe(true);
  });

  it("rejects addresses that are too short", () => {
    expect(ALGORAND_ADDRESS_REGEX.test("TOO_SHORT")).toBe(false);
  });

  it("rejects invalid characters", () => {
    const address =
      "0000000000000000000000000000000000000000000000000000000000000";
    expect(ALGORAND_ADDRESS_REGEX.test(address)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  displayAnswer,
  parseAndValidateAnswer,
} from "@/server/domain/answerSchemas";

describe("answerSchemas", () => {
  it("accepts plain text for text tasks", () => {
    const result = parseAndValidateAnswer("text", "hello");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(JSON.parse(result.stored)).toEqual({ text: "hello" });
    }
  });

  it("validates image_label with label field", () => {
    const result = parseAndValidateAnswer("image_label", { label: "stop sign" });
    expect(result.ok).toBe(true);
  });

  it("rejects empty captcha answer", () => {
    const result = parseAndValidateAnswer("captcha", { text: "" });
    expect(result.ok).toBe(false);
  });

  it("displayAnswer formats structured JSON", () => {
    const shown = displayAnswer('{"label":"yes","confidence":0.9}', "image_label");
    expect(shown).toContain("yes");
  });
});

import { z } from "zod";
import type { TaskType } from "@/server/domain/types";

export const textAnswerSchema = z.object({
  text: z.string().min(1),
});

export const captchaAnswerSchema = z.object({
  text: z.string().min(1),
});

export const imageLabelAnswerSchema = z.object({
  label: z.string().min(1),
  confidence: z.number().min(0).max(1).optional(),
});

export const verifyPhotoAnswerSchema = z.object({
  verdict: z.string().min(1),
  notes: z.string().optional(),
});

const schemaByType = {
  text: textAnswerSchema,
  captcha: captchaAnswerSchema,
  image_label: imageLabelAnswerSchema,
  verify_photo: verifyPhotoAnswerSchema,
} as const;

export type StructuredAnswer =
  | z.infer<typeof textAnswerSchema>
  | z.infer<typeof captchaAnswerSchema>
  | z.infer<typeof imageLabelAnswerSchema>
  | z.infer<typeof verifyPhotoAnswerSchema>;

/** Normalize worker/agent answer to canonical JSON string for storage */
export function parseAndValidateAnswer(
  taskType: TaskType,
  raw: unknown,
): { ok: true; stored: string } | { ok: false; error: string } {
  let parsed: unknown = raw;

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("{")) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        parsed = wrapPlainAnswer(taskType, trimmed);
      }
    } else {
      parsed = wrapPlainAnswer(taskType, trimmed);
    }
  }

  const schema = schemaByType[taskType];
  const result = schema.safeParse(parsed);
  if (!result.success) {
    return {
      ok: false,
      error: result.error.issues.map((i) => i.message).join("; "),
    };
  }

  return { ok: true, stored: JSON.stringify(result.data) };
}

function wrapPlainAnswer(taskType: TaskType, text: string): unknown {
  switch (taskType) {
    case "image_label":
      return { label: text };
    case "verify_photo":
      return { verdict: text };
    case "text":
    case "captcha":
    default:
      return { text };
  }
}

/** Human-readable answer for webhooks and API responses */
export function displayAnswer(stored: string, taskType: TaskType): string {
  try {
    const obj = JSON.parse(stored) as Record<string, unknown>;
    if (taskType === "image_label" && typeof obj.label === "string") {
      return obj.confidence !== undefined
        ? `${obj.label} (${obj.confidence})`
        : obj.label;
    }
    if (taskType === "verify_photo" && typeof obj.verdict === "string") {
      return obj.notes ? `${obj.verdict}: ${obj.notes}` : obj.verdict;
    }
    if (typeof obj.text === "string") return obj.text;
    return stored;
  } catch {
    return stored;
  }
}

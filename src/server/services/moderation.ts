import type { sql as SqlType } from "@/server/db";

type Sql = typeof SqlType;

const BLOCKED_KEYWORDS = [
  "child porn",
  "cp ",
  "illegal drugs",
  "hitman",
  "terrorist attack",
];

const BLOCKED_IMAGE_HOSTS = ["malware.example", "phish.example"];

export type ModerationResult =
  | { allowed: true }
  | { allowed: false; reason: string };

export function moderateTaskContent(input: {
  description: string;
  imageUrl?: string;
}): ModerationResult {
  const lower = input.description.toLowerCase();

  for (const keyword of BLOCKED_KEYWORDS) {
    if (lower.includes(keyword)) {
      return {
        allowed: false,
        reason: `Description blocked by content policy (${keyword.trim()})`,
      };
    }
  }

  if (input.imageUrl) {
    try {
      const host = new URL(input.imageUrl).hostname.toLowerCase();
      if (BLOCKED_IMAGE_HOSTS.some((h) => host.includes(h))) {
        return {
          allowed: false,
          reason: "Image URL blocked by content policy",
        };
      }
    } catch {
      return { allowed: false, reason: "Invalid image URL" };
    }
  }

  return { allowed: true };
}

export async function recordModerationRejection(
  sql: Sql,
  reason: string,
  payerAddress?: string | null,
) {
  await sql`
    INSERT INTO abuse_flags (kind, payer_address, details, status)
    VALUES (
      'manual_review',
      ${payerAddress ?? null},
      ${JSON.stringify({ source: "moderation", reason })}::jsonb,
      'open'
    )
  `;
}

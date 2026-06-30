import { createHmac, randomUUID } from "crypto";
import type { sql as SqlType } from "@/server/db";
import { env } from "@/server/env";

type Sql = typeof SqlType;

export type WebhookPayload = {
  taskId: string;
  status: "completed";
  answer: string;
  billedMinutes: number;
  finalAmount: number;
  refundAmount: number;
  payoutTxId?: string;
  refundTxId?: string;
  completedAt: string;
  consensus?: boolean;
  timestamp: number;
  nonce: string;
};

function signPayload(body: string): string {
  return createHmac("sha256", env.CRON_SECRET).update(body).digest("hex");
}

async function recordNonce(sql: Sql, nonce: string) {
  await sql`
    INSERT INTO webhook_nonces (nonce) VALUES (${nonce})
    ON CONFLICT (nonce) DO NOTHING
  `;
}

/**
 * Fire-and-forget webhook to the agent's callbackUrl.
 * Includes HMAC signature, timestamp, and nonce for replay protection.
 */
export async function sendTaskWebhook(
  sql: Sql,
  callbackUrl: string,
  payload: Omit<WebhookPayload, "timestamp" | "nonce">,
): Promise<void> {
  const nonce = randomUUID();
  const timestamp = Date.now();
  const fullPayload: WebhookPayload = { ...payload, timestamp, nonce };
  const body = JSON.stringify(fullPayload);
  const signature = signPayload(body);

  try {
    await fetch(callbackUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Tempus-Signature": signature,
        "X-Tempus-Timestamp": String(timestamp),
        "X-Tempus-Nonce": nonce,
      },
      body,
      signal: AbortSignal.timeout(5_000),
    });
    await recordNonce(sql, nonce);
  } catch (error) {
    console.error(`Webhook failed for task ${payload.taskId}:`, error);
  }
}

/** Verify webhook on agent side — reject replays older than 5 minutes */
export function verifyWebhookSignature(
  body: string,
  signature: string,
  timestamp: number,
  maxAgeMs = 5 * 60 * 1000,
): boolean {
  const age = Date.now() - timestamp;
  if (age < 0 || age > maxAgeMs) return false;
  const expected = signPayload(body);
  return expected === signature;
}

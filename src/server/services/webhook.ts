import { createHmac } from "crypto";
import { env } from "@/server/env";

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
};

function signPayload(body: string): string {
  return createHmac("sha256", env.CRON_SECRET).update(body).digest("hex");
}

/**
 * Fire-and-forget webhook to the agent's callbackUrl.
 * Includes HMAC signature so agents can verify authenticity.
 */
export async function sendTaskWebhook(
  callbackUrl: string,
  payload: WebhookPayload,
): Promise<void> {
  const body = JSON.stringify(payload);
  const signature = signPayload(body);

  try {
    await fetch(callbackUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Tempus-Signature": signature,
      },
      body,
      signal: AbortSignal.timeout(5_000),
    });
  } catch (error) {
    console.error(`Webhook failed for task ${payload.taskId}:`, error);
  }
}

import { createTRPCClient, httpBatchLink } from "@trpc/client";
import type { AppRouter } from "../../../src/server/api/root";

export type TempusClientOptions = {
  baseUrl?: string;
  idempotencyKey?: string;
};

export type CreateTaskInput = {
  description: string;
  taskType?: "text" | "image_label" | "captcha" | "verify_photo";
  maxMinutes?: number;
  payerAddress?: string;
  callbackUrl?: string;
};

export type PaymentRequired = {
  needsPayment: true;
  taskId: string;
  escrowAmount: number;
  platformAddress: string;
  note: string;
  surgeMultiplier?: number;
  expiresAt?: string;
  refundPolicy?: string;
};

export class TempusClient {
  private baseUrl: string;
  private idempotencyKey: string;
  trpc: ReturnType<typeof createTRPCClient<AppRouter>>;

  constructor(options: TempusClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? "http://localhost:3000";
    this.idempotencyKey =
      options.idempotencyKey ?? `tempus-${Date.now()}-${Math.random()}`;
    this.trpc = createTRPCClient<AppRouter>({
      links: [httpBatchLink({ url: `${this.baseUrl}/api/trpc` })],
    });
  }

  async createTask(body: CreateTaskInput): Promise<PaymentRequired | Record<string, unknown>> {
    const res = await fetch(`${this.baseUrl}/api/v1/task`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": this.idempotencyKey,
      },
      body: JSON.stringify(body),
    });

    if (res.status === 402) {
      const data = (await res.json()) as PaymentRequired & { escrowAmount: number };
      return { ...data, needsPayment: true as const };
    }

    if (!res.ok) {
      throw new Error(`Create failed: ${res.status} ${await res.text()}`);
    }

    return res.json() as Promise<Record<string, unknown>>;
  }

  async verifyPayment(
    taskId: string,
    txId: string,
    body: CreateTaskInput,
  ) {
    const res = await fetch(`${this.baseUrl}/api/v1/task`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": this.idempotencyKey,
        "X-Task-Id": taskId,
        "X-Payment-Tx-Id": txId,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Verify failed: ${await res.text()}`);
    }

    return res.json();
  }

  /** Long-poll until task reaches terminal state */
  async syncTask(
    body: CreateTaskInput & { timeoutSeconds?: number },
    txId?: string,
    taskId?: string,
  ) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Idempotency-Key": this.idempotencyKey,
    };
    if (taskId && txId) {
      headers["X-Task-Id"] = taskId;
      headers["X-Payment-Tx-Id"] = txId;
    }

    const res = await fetch(`${this.baseUrl}/api/v1/task/sync`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    if (res.status === 402) {
      return { needsPayment: true as const, ...(await res.json()) };
    }

    if (!res.ok) {
      throw new Error(`Sync failed: ${await res.text()}`);
    }

    return res.json();
  }

  async getPriceQuote() {
    const res = await fetch(`${this.baseUrl}/api/v1/price`);
    if (!res.ok) throw new Error(`Price quote failed: ${res.status}`);
    return res.json();
  }

  async waitForResult(taskId: string, timeoutMs = 600_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const task = await this.trpc.task.getResult.query({ taskId });
      if (["completed", "expired", "refunded", "disputed"].includes(task.status)) {
        return task;
      }
      await new Promise((r) => setTimeout(r, 2_000));
    }
    throw new Error("Timed out waiting for task completion");
  }
}

/** Verify incoming webhook HMAC (agent-side) */
export function verifyWebhookSignature(
  body: string,
  signature: string,
  secret: string,
  timestamp: number,
  maxAgeMs = 5 * 60 * 1000,
): boolean {
  const age = Date.now() - timestamp;
  if (age < 0 || age > maxAgeMs) return false;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const crypto = require("crypto") as typeof import("crypto");
  const expected = crypto
    .createHmac("sha256", secret)
    .update(body)
    .digest("hex");
  return expected === signature;
}

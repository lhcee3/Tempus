import { z } from "zod";
import { createTaskInputSchema } from "@/server/domain/types";
import { build402Response, extractPaymentHeaders } from "@/server/payments/x402";
import { checkRateLimit, clientIp } from "@/server/services/rateLimit";
import { createTaskService } from "@/server/services/taskService";
import { X402_HEADERS } from "@/utils/constants";

const batchBodySchema = z.object({
  tasks: z.array(createTaskInputSchema).min(1).max(10),
});

const BATCH_HEADER = "x-batch-id";

/**
 * Create multiple tasks under one batchId — single USDC payment covers all.
 */
export async function POST(request: Request) {
  const idempotencyKey = request.headers.get("idempotency-key");
  if (!idempotencyKey) {
    return Response.json(
      { error: "Idempotency-Key header is required" },
      { status: 400 },
    );
  }

  const batchIdHeader = request.headers.get(BATCH_HEADER);
  const txId = request.headers.get(X402_HEADERS.PAYMENT_TX_ID);

  if (batchIdHeader && txId) {
    try {
      const service = createTaskService((await import("@/server/db")).sql);
      const result = await service.verifyBatchPayment(batchIdHeader, txId);
      return Response.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Batch verify failed";
      return Response.json({ error: message }, { status: 400 });
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = batchBodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "validation_error", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { sql } = await import("@/server/db");
  const ip = clientIp(request);
  const rate = await checkRateLimit(sql, "task:create:ip", ip);
  if (!rate.allowed) {
    return Response.json(
      { error: "rate_limit_exceeded", retryAfterSeconds: rate.retryAfterSeconds },
      { status: 429 },
    );
  }

  const batchId = crypto.randomUUID();
  const service = createTaskService(sql);
  const created = [];

  try {
    for (const taskInput of parsed.data.tasks) {
      created.push(await service.createTask(taskInput, batchId));
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Batch create failed";
    const status = message.includes("content policy") ? 422 : 500;
    return Response.json({ error: message }, { status });
  }

  const totalEscrow = created.reduce((sum, t) => sum + t.escrowAmount, 0);
  const first = created[0];

  return build402Response({
    taskId: batchId,
    amount: totalEscrow,
    currency: "USDC",
    network: first.network,
    assetId: first.usdcAssetId,
    platformAddress: first.platformAddress,
    note: batchId,
    rateUsdcPerMin: first.ratePerMin,
    maxMinutes: first.maxMinutes,
    escrowAmount: totalEscrow,
    message: `Batch of ${created.length} tasks — pay ${totalEscrow} USDC with note ${batchId}`,
    batchId,
    tasks: created.map((t) => ({
      taskId: t.taskId,
      escrowAmount: t.escrowAmount,
    })),
  });
}

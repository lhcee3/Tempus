import { z } from "zod";
import { createTaskInputSchema } from "@/server/domain/types";
import {
  build402Response,
  extractPaymentHeaders,
} from "@/server/payments/x402";
import { checkRateLimit, clientIp } from "@/server/services/rateLimit";
import { createTaskService } from "@/server/services/taskService";

const syncBodySchema = createTaskInputSchema.extend({
  timeoutSeconds: z.number().int().min(5).max(600).default(300),
});

/**
 * Create + pay + long-poll until terminal state (sync agent flow).
 */
export async function POST(request: Request) {
  const idempotencyKey = request.headers.get("idempotency-key");
  if (!idempotencyKey) {
    return Response.json(
      { error: "Idempotency-Key header is required" },
      { status: 400 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = syncBodySchema.safeParse(body);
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

  const service = createTaskService(sql);
  const { taskId: headerTaskId, txId } = extractPaymentHeaders(request);
  const { timeoutSeconds, ...createInput } = parsed.data;

  if (headerTaskId && txId) {
    try {
      await service.verifyPayment(headerTaskId, txId);
      const task = await service.waitForTerminalState(
        headerTaskId,
        timeoutSeconds * 1000,
      );
      return Response.json({
        status: task.status,
        taskId: headerTaskId,
        task,
        synced: true,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sync failed";
      const status = message.includes("timeout") ? 408 : 400;
      return Response.json({ error: message }, { status });
    }
  }

  try {
    const created = await service.createTask(createInput);
    const paymentDetails = {
      taskId: created.taskId,
      amount: created.escrowAmount,
      currency: "USDC" as const,
      network: created.network,
      assetId: created.usdcAssetId,
      platformAddress: created.platformAddress,
      note: created.note,
      rateUsdcPerMin: created.ratePerMin,
      maxMinutes: created.maxMinutes,
      escrowAmount: created.escrowAmount,
      surgeMultiplier: created.surgeMultiplier,
      expiresAt: created.expiresAt,
      refundPolicy: created.refundPolicy,
      minimumBillableSeconds: 15,
      message: `Pay then retry with payment headers; will long-poll up to ${timeoutSeconds}s`,
    };

    return build402Response(paymentDetails);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Create failed";
    const status = message.includes("content policy") ? 422 : 500;
    return Response.json({ error: message }, { status });
  }
}

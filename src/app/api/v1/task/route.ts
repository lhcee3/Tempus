import { createTaskInputSchema } from "@/server/domain/types";
import {
  build402Response,
  extractPaymentHeaders,
} from "@/server/payments/x402";
import {
  getIdempotentResponse,
  storeIdempotentResponse,
} from "@/server/services/idempotency";
import { checkRateLimit, clientIp } from "@/server/services/rateLimit";
import { createTaskService } from "@/server/services/taskService";

const IDEMPOTENCY_HEADER = "idempotency-key";

/**
 * x402 Agent API — machine-native pay-per-minute endpoint.
 */
export async function POST(request: Request) {
  const idempotencyKey = request.headers.get(IDEMPOTENCY_HEADER);
  const { taskId: headerTaskId, txId } = extractPaymentHeaders(request);

  if (!headerTaskId && !idempotencyKey) {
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

  const parsed = createTaskInputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "validation_error", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { sql } = await import("@/server/db");
  const service = createTaskService(sql);

  if (!headerTaskId) {
    const ip = clientIp(request);
    const rate = await checkRateLimit(sql, "task:create:ip", ip);
    if (!rate.allowed) {
      return Response.json(
        {
          error: "rate_limit_exceeded",
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        { status: 429 },
      );
    }
  }

  if (idempotencyKey && !headerTaskId) {
    const cached = await getIdempotentResponse<Record<string, unknown>>(
      sql,
      idempotencyKey,
    );
    if (cached) {
      return build402Response(cached as Parameters<typeof build402Response>[0]);
    }
  }

  if (headerTaskId && txId) {
    try {
      const result = await service.verifyPayment(headerTaskId, txId);
      const task: Record<string, unknown> = await service.getPublicResult(headerTaskId);
      return Response.json({
        status: result.status,
        taskId: headerTaskId,
        task,
        refunded: task.refunded ?? false,
        refundAmount: task.refund_amount,
        message: "Payment verified. Task is live in the worker queue.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Payment failed";
      return Response.json({ error: message }, { status: 400 });
    }
  }

  try {
    const created = await service.createTask(parsed.data);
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
      message: `Pay up to ${created.maxMinutes} min @ $${created.ratePerMin}/min`,
    };

    if (idempotencyKey) {
      await storeIdempotentResponse(
        sql,
        idempotencyKey,
        created.taskId,
        paymentDetails,
      );
    }

    return build402Response(paymentDetails);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Create failed";
    const status = message.includes("content policy") ? 422 : 500;
    return Response.json({ error: message }, { status });
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const taskId = searchParams.get("taskId");

  if (!taskId) {
    return Response.json(
      { error: "taskId query parameter required" },
      { status: 400 },
    );
  }

  try {
    const service = createTaskService((await import("@/server/db")).sql);
    const task: Record<string, unknown> = await service.getPublicResult(taskId);
    return Response.json({
      task,
      refunded: task.refunded ?? false,
      refundAmount: task.refund_amount,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Not found";
    return Response.json({ error: message }, { status: 404 });
  }
}

import { createTaskInputSchema } from "@/server/domain/types";
import {
  build402Response,
  buildPaymentInstructions,
  extractPaymentHeaders,
} from "@/server/payments/x402";
import { createTaskService } from "@/server/services/taskService";

/**
 * x402 Agent API — machine-native pay-per-minute endpoint.
 *
 * POST without payment headers → 402 Payment Required + taskId
 * POST with X-Payment-Tx-Id + X-Task-Id → verify payment → 200
 */
export async function POST(request: Request) {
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

  const { taskId: headerTaskId, txId } = extractPaymentHeaders(request);
  const service = createTaskService(
    (await import("@/server/db")).sql,
  );

  // Payment retry path
  if (headerTaskId && txId) {
    try {
      const result = await service.verifyPayment(headerTaskId, txId);
      const task = await service.getResult(headerTaskId);
      return Response.json({
        status: result.status,
        taskId: headerTaskId,
        task,
        message: "Payment verified. Task is live in the worker queue.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Payment failed";
      return Response.json({ error: message }, { status: 400 });
    }
  }

  // Create task → request payment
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
      message: `Pay up to ${created.maxMinutes} min @ $${created.ratePerMin}/min`,
    };

    return build402Response(paymentDetails);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Create failed";
    return Response.json({ error: message }, { status: 500 });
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
    const service = createTaskService(
      (await import("@/server/db")).sql,
    );
    const task = await service.getResult(taskId);
    return Response.json({ task });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Not found";
    return Response.json({ error: message }, { status: 404 });
  }
}

// Re-export for agent SDK docs
export { buildPaymentInstructions };

import type { AppRouter } from "@/server/api/root";
import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import { X402_HEADERS } from "@/utils/constants";

const API_BASE = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export function createAgentClient(baseUrl = API_BASE) {
  return createTRPCProxyClient<AppRouter>({
    links: [httpBatchLink({ url: `${baseUrl}/api/trpc` })],
  });
}

/** x402 flow: POST task → 402 → pay → retry with headers */
export async function createTaskViaX402(
  body: Record<string, unknown>,
  baseUrl = API_BASE,
) {
  const res = await fetch(`${baseUrl}/api/v1/task`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (res.status === 402) {
    const payment = (await res.json()) as { taskId: string; escrowAmount: number };
    return { needsPayment: true as const, ...payment };
  }

  if (!res.ok) {
    throw new Error(`Create failed: ${res.status}`);
  }

  return { needsPayment: false as const, ...(await res.json()) };
}

export async function verifyPaymentViaX402(
  taskId: string,
  txId: string,
  body: Record<string, unknown>,
  baseUrl = API_BASE,
) {
  const res = await fetch(`${baseUrl}/api/v1/task`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [X402_HEADERS.TASK_ID]: taskId,
      [X402_HEADERS.PAYMENT_TX_ID]: txId,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`Verify failed: ${await res.text()}`);
  }

  return res.json();
}

export async function waitForCompletion(
  client: ReturnType<typeof createAgentClient>,
  taskId: string,
  options: { intervalMs?: number; timeoutMs?: number } = {},
) {
  const { intervalMs = 2_000, timeoutMs = 600_000 } = options;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const task = await client.task.getResult.query({ taskId });
    if (task.status === "completed") return task;
    if (task.status === "expired") {
      throw new Error("Task expired before completion");
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }

  throw new Error("Timed out waiting for completion");
}

async function main() {
  const description = process.argv[2] ?? "What is the capital of France?";
  console.log("Creating task via x402...");
  const result = await createTaskViaX402({
    description,
    taskType: "text",
    maxMinutes: 3,
  });

  if (result.needsPayment) {
    console.log("\n402 Payment Required:");
    console.log("  taskId:", result.taskId);
    console.log("  escrow:", result.escrowAmount, "USDC");
    console.log("\nSend USDC, then:");
    console.log(
      `  verifyPaymentViaX402("${result.taskId}", "<txId>", { description: "..." })`,
    );
  }
}

main().catch(console.error);

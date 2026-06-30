import { sql } from "@/server/db";
import { getQueueForWorker } from "@/server/services/queueService";
import { TASK_TYPES, type TaskType } from "@/server/domain/types";

/**
 * Server-Sent Events stream of paid tasks for the worker dashboard.
 * Query: workerAddress (required), types (comma-separated task types)
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const workerAddress = searchParams.get("workerAddress");
  const typesParam = searchParams.get("types");

  if (!workerAddress) {
    return Response.json(
      { error: "workerAddress query parameter required" },
      { status: 400 },
    );
  }

  const taskTypes = typesParam
    ? typesParam
        .split(",")
        .filter((t): t is TaskType =>
          TASK_TYPES.includes(t as TaskType),
        )
    : undefined;

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: unknown) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(data)}\n\n`),
        );
      };

      send({ type: "connected", timestamp: Date.now() });

      let active = true;
      request.signal.addEventListener("abort", () => {
        active = false;
        controller.close();
      });

      while (active) {
        try {
          const tasks = await getQueueForWorker(sql, workerAddress, taskTypes);
          send({ type: "tasks", tasks, timestamp: Date.now() });
        } catch {
          send({ type: "error", message: "Failed to fetch tasks" });
        }

        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

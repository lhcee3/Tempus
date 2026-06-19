import { sql } from "@/server/db";

/**
 * Server-Sent Events stream of paid tasks for the worker dashboard.
 * Replaces polling with a live connection (falls back to polling if SSE fails).
 */
export async function GET(request: Request) {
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
          const tasks = (await sql`
            SELECT
              id, description, task_type, payload, escrow_amount,
              rate_usdc_per_min, max_minutes, estimated_minutes, created_at
            FROM tasks
            WHERE status = 'paid'
            ORDER BY created_at ASC
            LIMIT 20
          `) as unknown[];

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

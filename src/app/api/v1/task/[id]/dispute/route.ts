import { createTaskService } from "@/server/services/taskService";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: taskId } = await params;

  let body: { reason?: string };
  try {
    body = (await request.json()) as { reason?: string };
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.reason?.trim()) {
    return Response.json({ error: "reason is required" }, { status: 400 });
  }

  try {
    const service = createTaskService((await import("@/server/db")).sql);
    const result = await service.disputeTask(taskId, body.reason.trim());
    return Response.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Dispute failed";
    return Response.json({ error: message }, { status: 400 });
  }
}

import "server-only";
import { appRouter } from "@/server/api/root";
import { createCallerFactory, createTRPCContext } from "@/server/api/trpc";

const createCaller = createCallerFactory(appRouter);

/**
 * Server-side tRPC caller for React Server Components.
 * Bypasses HTTP — calls procedures directly on the server.
 *
 * Example:
 *   const api = await getServerApi();
 *   const tasks = await api.task.getPaid();
 */
export async function getServerApi() {
  const ctx = await createTRPCContext();
  return createCaller(ctx);
}

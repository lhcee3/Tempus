import { router } from "@/server/api/trpc";
import { healthRouter } from "@/server/api/routers/health";
import { taskRouter } from "@/server/api/routers/task";
import { workerRouter } from "@/server/api/routers/worker";

/**
 * Root tRPC router — combine all sub-routers here.
 * Client code imports `AppRouter` for end-to-end type safety.
 */
export const appRouter = router({
  task: taskRouter,
  health: healthRouter,
  worker: workerRouter,
});

export type AppRouter = typeof appRouter;

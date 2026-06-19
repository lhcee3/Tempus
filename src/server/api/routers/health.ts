import { publicProcedure, router } from "@/server/api/trpc";

export const healthRouter = router({
  health: publicProcedure.query(() => ({
    status: "ok" as const,
    timestamp: Date.now(),
  })),
});

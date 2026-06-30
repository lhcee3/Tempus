import { publicProcedure, router } from "@/server/api/trpc";
import { getPlatformStatus } from "@/server/services/metrics";

export const healthRouter = router({
  health: publicProcedure.query(() => ({
    status: "ok" as const,
    timestamp: Date.now(),
  })),

  platformStatus: publicProcedure.query(async ({ ctx }) => {
    return getPlatformStatus(ctx.sql);
  }),
});

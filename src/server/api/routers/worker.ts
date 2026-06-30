import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { algorandAddressSchema } from "@/server/domain/types";
import { publicProcedure, router } from "@/server/api/trpc";
import { verifyWorkerSignature } from "@/server/services/walletAuth";
import { ensureWorker } from "@/server/services/workerReputation";

export const workerRouter = router({
  /**
   * Verify Pera Wallet signature after connect.
   * Proves the worker controls the address before claiming paid tasks.
   */
  verify: publicProcedure
    .input(
      z.object({
        address: algorandAddressSchema,
        timestamp: z.number().int().positive(),
        signatureBase64: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const valid = verifyWorkerSignature(input);
      if (!valid) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Invalid or expired wallet signature",
        });
      }

      await ensureWorker(ctx.sql, input.address);

      await ctx.sql`
        UPDATE workers
        SET signature_verified = TRUE
        WHERE address = ${input.address}
      `;

      return {
        verified: true as const,
        address: input.address,
      };
    }),

  profile: publicProcedure
    .input(z.object({ address: algorandAddressSchema }))
    .query(async ({ ctx, input }) => {
      const rows = (await ctx.sql`
        SELECT address, accuracy_score, gold_correct, gold_total,
               probation, tasks_completed, total_earned, signature_verified
        FROM workers WHERE address = ${input.address}
      `) as Array<{
        address: string;
        accuracy_score: number;
        gold_correct: number;
        gold_total: number;
        probation: boolean;
        tasks_completed: number;
        total_earned: number;
        signature_verified: boolean;
      }>;

      return rows[0] ?? null;
    }),
});

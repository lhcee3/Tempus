import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  algorandAddressSchema,
  createTaskInputSchema,
  taskTypeSchema,
} from "@/server/domain/types";
import { publicProcedure, router } from "@/server/api/trpc";
import { checkRateLimit } from "@/server/services/rateLimit";
import { createTaskService } from "@/server/services/taskService";

export type { TaskRow } from "@/server/domain/types";

export const taskRouter = router({
  create: publicProcedure
    .input(createTaskInputSchema)
    .mutation(async ({ ctx, input }) => {
      return createTaskService(ctx.sql).createTask(input);
    }),

  verifyPayment: publicProcedure
    .input(
      z.object({
        taskId: z.string().uuid(),
        txId: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return createTaskService(ctx.sql).verifyPayment(input.taskId, input.txId);
    }),

  getResult: publicProcedure
    .input(z.object({ taskId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      return createTaskService(ctx.sql).getResult(input.taskId);
    }),

  getPaid: publicProcedure
    .input(
      z.object({
        workerAddress: algorandAddressSchema,
        taskTypes: z.array(taskTypeSchema).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      return createTaskService(ctx.sql).getPaidTasks(
        input.workerAddress,
        input.taskTypes,
      );
    }),

  claim: publicProcedure
    .input(
      z.object({
        taskId: z.string().uuid(),
        workerAddress: algorandAddressSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const rate = await checkRateLimit(
        ctx.sql,
        "task:claim:wallet",
        input.workerAddress,
      );
      if (!rate.allowed) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: `Rate limit exceeded — retry in ${rate.retryAfterSeconds}s`,
        });
      }
      return createTaskService(ctx.sql).claimTask(
        input.taskId,
        input.workerAddress,
      );
    }),

  submit: publicProcedure
    .input(
      z.object({
        taskId: z.string().uuid(),
        workerAddress: algorandAddressSchema,
        answer: z.union([z.string().min(1), z.record(z.string(), z.unknown())]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const rate = await checkRateLimit(
        ctx.sql,
        "task:submit:wallet",
        input.workerAddress,
      );
      if (!rate.allowed) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: `Rate limit exceeded — retry in ${rate.retryAfterSeconds}s`,
        });
      }
      return createTaskService(ctx.sql).submitAnswer(
        input.taskId,
        input.workerAddress,
        input.answer,
      );
    }),

  dispute: publicProcedure
    .input(
      z.object({
        taskId: z.string().uuid(),
        reason: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return createTaskService(ctx.sql).disputeTask(
        input.taskId,
        input.reason,
      );
    }),
});

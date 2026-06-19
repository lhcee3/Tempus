import { initTRPC } from "@trpc/server";
import { sql } from "@/server/db";

/**
 * tRPC context — shared by every procedure.
 * No auth in MVP: context only provides the database client.
 */
export const createTRPCContext = async () => {
  return { sql };
};

export type TRPCContext = Awaited<ReturnType<typeof createTRPCContext>>;

const t = initTRPC.context<TRPCContext>().create();

export const router = t.router;
export const publicProcedure = t.procedure;
export const createCallerFactory = t.createCallerFactory;

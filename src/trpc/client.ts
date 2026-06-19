import { createTRPCClient, httpBatchLink } from "@trpc/client";
import type { AppRouter } from "@/server/api/root";

/**
 * Vanilla tRPC client for scripts and tests (no React).
 * Usage: import { trpcClient } from '@/trpc/client'
 */
export const trpcClient = createTRPCClient<AppRouter>({
  links: [
    httpBatchLink({
      url: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/trpc`,
    }),
  ],
});

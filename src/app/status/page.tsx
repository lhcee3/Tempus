"use client";

import Link from "next/link";
import { trpc } from "@/trpc/react";
import { Card } from "@/components/ui/Card";
import { Stat } from "@/components/ui/Stat";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";
import { Badge } from "@/components/ui/Badge";

export default function StatusPage() {
  const status = trpc.health.platformStatus.useQuery(undefined, {
    refetchInterval: 10_000,
  });

  const data = status.data;

  return (
    <div className="mx-auto max-w-2xl p-8">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text)]">Platform status</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Live Tempus health metrics</p>
        </div>
        <Link href="/" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)]">
          Home
        </Link>
      </header>

      {status.isLoading && (
        <div className="space-y-4">
          <Skeleton height={48} />
          <SkeletonCard />
        </div>
      )}

      {status.error && (
        <p className="text-sm text-[var(--danger)]">{status.error.message}</p>
      )}

      {data && (
        <div className="space-y-4">
          <Badge
            variant={data.status === "operational" ? "success" : "warning"}
            className="block w-fit px-4 py-2 text-sm font-medium"
          >
            {data.status === "operational" ? "● Operational" : "● Degraded"}
            {data.deadLetters24h > 0 &&
              ` — ${data.deadLetters24h} dead letter(s) in 24h`}
          </Badge>

          <Card>
            <div className="grid grid-cols-2 gap-6">
              <Stat label="Queue depth" value={String(data.paidQueueDepth)} mono />
              <Stat label="Surge multiplier" value={`${data.surgeMultiplier}×`} mono />
              <Stat label="Effective rate" value={`$${data.effectiveRateUsdcPerMin}/min`} mono />
              <Stat
                label="Avg pickup (5m)"
                value={
                  data.avgPickupSeconds != null
                    ? `${Math.round(data.avgPickupSeconds)}s`
                    : "—"
                }
                mono
              />
              <Stat label="Active workers" value={String(data.activeWorkers)} mono />
              <Stat label="Completed today" value={String(data.tasksCompletedToday)} mono />
              <Stat label="Open abuse flags" value={String(data.openAbuseFlags)} mono />
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { trpc } from "@/trpc/react";

export default function StatusPage() {
  const status = trpc.health.platformStatus.useQuery(undefined, {
    refetchInterval: 10_000,
  });

  const data = status.data;

  return (
    <div className="mx-auto max-w-2xl p-8">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Platform status</h1>
          <p className="mt-1 text-sm text-zinc-500">Live Tempus health metrics</p>
        </div>
        <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-700">
          Home
        </Link>
      </header>

      {status.isLoading && (
        <p className="text-sm text-zinc-500">Loading metrics…</p>
      )}

      {status.error && (
        <p className="text-sm text-red-600">{status.error.message}</p>
      )}

      {data && (
        <div className="space-y-4">
          <div
            className={`rounded-xl border px-4 py-3 text-sm font-medium ${
              data.status === "operational"
                ? "border-green-200 bg-green-50 text-green-800"
                : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            {data.status === "operational" ? "● Operational" : "● Degraded"}
            {data.deadLetters24h > 0 &&
              ` — ${data.deadLetters24h} dead letter(s) in 24h`}
          </div>

          <dl className="grid grid-cols-2 gap-4 rounded-xl border border-zinc-200 bg-white p-6 text-sm">
            <Metric label="Queue depth" value={String(data.paidQueueDepth)} />
            <Metric
              label="Surge multiplier"
              value={`${data.surgeMultiplier}×`}
            />
            <Metric
              label="Effective rate"
              value={`$${data.effectiveRateUsdcPerMin}/min`}
            />
            <Metric
              label="Avg pickup (5m)"
              value={
                data.avgPickupSeconds != null
                  ? `${Math.round(data.avgPickupSeconds)}s`
                  : "—"
              }
            />
            <Metric label="Active workers" value={String(data.activeWorkers)} />
            <Metric
              label="Completed today"
              value={String(data.tasksCompletedToday)}
            />
            <Metric
              label="Open abuse flags"
              value={String(data.openAbuseFlags)}
            />
          </dl>
        </div>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-zinc-500">{label}</dt>
      <dd className="mt-1 font-mono text-lg text-zinc-900">{value}</dd>
    </div>
  );
}

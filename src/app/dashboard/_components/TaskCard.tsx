"use client";

import type { TaskPayload, TaskType } from "@/server/domain/types";
import { Badge } from "@/components/ui/Badge";

type PaidTask = {
  id: string;
  description: string;
  task_type: TaskType;
  payload: TaskPayload;
  escrow_amount: number;
  rate_usdc_per_min: number;
  max_minutes: number;
  estimated_minutes: number;
  created_at: string;
  maxEarnings?: number;
};

export function TaskCardContent({ task }: { task: PaidTask }) {
  const payload =
    typeof task.payload === "string"
      ? (JSON.parse(task.payload) as TaskPayload)
      : task.payload;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Badge>{task.task_type.replace("_", " ")}</Badge>
        <span className="text-xs text-[var(--text-muted)]">
          up to ${(task.maxEarnings ?? task.escrow_amount).toFixed(2)} USDC
        </span>
      </div>

      <p className="text-sm text-[var(--text)]">{task.description}</p>

      {payload.context && (
        <p className="text-xs text-[var(--text-muted)]">{payload.context}</p>
      )}

      {payload.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={payload.imageUrl}
          alt="Task reference"
          className="max-h-48 rounded-lg border border-[var(--border)] object-contain"
        />
      )}

      {payload.options && payload.options.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {payload.options.map((opt) => (
            <span
              key={opt}
              className="rounded-md border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--text-muted)]"
            >
              {opt}
            </span>
          ))}
        </div>
      )}

      <p className="text-xs text-[var(--text-faint)]">
        ${task.rate_usdc_per_min.toFixed(2)}/min · max {task.max_minutes} min
      </p>
    </div>
  );
}

export type { PaidTask };

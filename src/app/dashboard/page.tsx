"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { trpc } from "@/trpc/react";
import {
  CLAIM_TIMEOUT_MINUTES,
  SESSION_EARNINGS_KEY,
} from "@/utils/constants";
import type { TaskType } from "@/server/domain/types";
import {
  TaskCardContent,
  type PaidTask,
} from "@/app/dashboard/_components/TaskCard";
import {
  loadTaskTypeFilters,
  TaskTypeFilter,
} from "@/app/dashboard/_components/TaskTypeFilter";
import { useTaskStream } from "@/app/dashboard/_components/useTaskStream";
import { WorkerAuth } from "@/app/dashboard/_components/WorkerAuth";
import { WORKER_ADDRESS_KEY, WORKER_VERIFIED_KEY } from "@/utils/peraWallet";
import { useToast } from "@/components/ui/Toast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

export default function DashboardPage() {
  const { toast } = useToast();
  const [workerAddress, setWorkerAddress] = useState(
    () => (typeof window !== "undefined" ? localStorage.getItem(WORKER_ADDRESS_KEY) ?? "" : ""),
  );
  const [verified, setVerified] = useState(
    () =>
      typeof window !== "undefined"
        ? localStorage.getItem(WORKER_VERIFIED_KEY) === "true"
        : false,
  );
  const [taskTypes, setTaskTypes] = useState<TaskType[]>(
    () => (typeof window !== "undefined" ? loadTaskTypeFilters() : []),
  );
  const [sessionEarnings, setSessionEarnings] = useState(() => {
    if (typeof window === "undefined") return 0;
    const e = Number.parseFloat(localStorage.getItem(SESSION_EARNINGS_KEY) ?? "0");
    return Number.isFinite(e) ? e : 0;
  });
  const [claimedTask, setClaimedTask] = useState<PaidTask | null>(null);
  const [answer, setAnswer] = useState("");
  const [selectedOption, setSelectedOption] = useState("");

  const utils = trpc.useUtils();
  const enabledTypes = taskTypes.length > 0 ? taskTypes : undefined;

  const stream = useTaskStream<PaidTask>(Boolean(workerAddress) && !claimedTask, {
    workerAddress,
    taskTypes: enabledTypes,
  });

  const priceQuote = trpc.health.platformStatus.useQuery(undefined, {
    refetchInterval: 15_000,
    enabled: Boolean(workerAddress),
  });

  const workerProfile = trpc.worker.profile.useQuery(
    { address: workerAddress },
    { enabled: Boolean(workerAddress) },
  );

  const paidTasksQuery = trpc.task.getPaid.useQuery(
    { workerAddress, taskTypes: enabledTypes },
    {
      refetchInterval: stream.connected ? false : 3_000,
      enabled: Boolean(workerAddress) && !stream.connected,
    },
  );

  const tasks = stream.connected ? stream.tasks : (paidTasksQuery.data ?? []);

  const claimMutation = trpc.task.claim.useMutation({
    onSuccess: () => {
      void utils.task.getPaid.invalidate();
    },
    onError: (error) => toast(error.message, "error"),
  });

  const submitMutation = trpc.task.submit.useMutation({
    onSuccess: (data) => {
      const billed = data.billedMinutes ?? 1;
      const earned = data.finalAmount ?? 0;
      const txPart =
        "payoutTxId" in data && data.payoutTxId
          ? ` · tx: ${data.payoutTxId.slice(0, 12)}…`
          : " · payout pending";
      const goldPart =
        "goldTask" in data && data.goldTask
          ? ` · accuracy ${(data.accuracyScore * 100).toFixed(0)}%${data.correct ? " ✓" : " ✗"}`
          : "";

      if (earned > 0) {
        const next = sessionEarnings + earned;
        setSessionEarnings(next);
        localStorage.setItem(SESSION_EARNINGS_KEY, String(next));
      }

      toast(
        `Paid $${earned.toFixed(2)} USDC for ${billed} min${txPart}${goldPart}`,
        "success",
      );
      setClaimedTask(null);
      setAnswer("");
      setSelectedOption("");
      void utils.task.getPaid.invalidate();
      void utils.worker.profile.invalidate();
    },
    onError: (error) => toast(error.message, "error"),
  });

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  function handleClaim(task: PaidTask) {
    claimMutation.mutate(
      { taskId: task.id, workerAddress },
      { onSuccess: () => setClaimedTask(task) },
    );
  }

  function handleSubmit() {
    if (!claimedTask) return;
    const finalAnswer =
      claimedTask.task_type === "image_label" ||
      claimedTask.task_type === "captcha" ||
      claimedTask.task_type === "verify_photo"
        ? selectedOption || answer.trim()
        : answer.trim();

    if (!finalAnswer) return;

    submitMutation.mutate({
      taskId: claimedTask.id,
      workerAddress,
      answer: finalAnswer,
    });
  }

  function handleDisconnect() {
    localStorage.removeItem(WORKER_ADDRESS_KEY);
    localStorage.removeItem(WORKER_VERIFIED_KEY);
    localStorage.removeItem(SESSION_EARNINGS_KEY);
    setWorkerAddress("");
    setVerified(false);
    setSessionEarnings(0);
  }

  const payload =
    claimedTask &&
    (typeof claimedTask.payload === "string"
      ? JSON.parse(claimedTask.payload)
      : claimedTask.payload);

  if (!workerAddress) {
    return (
      <WorkerAuth
        onAuthenticated={(addr) => {
          setWorkerAddress(addr);
          setVerified(localStorage.getItem(WORKER_VERIFIED_KEY) === "true");
        }}
      />
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-3xl p-4 sm:p-8">
      <header className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text)]">Live queue</h1>
          <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">{workerAddress}</p>
          <div className="mt-1 flex flex-wrap gap-2 text-xs text-[var(--text-faint)]">
            <span className="flex items-center gap-1">
              {stream.connected ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-[var(--accent-2)]" />
                  Live (SSE)
                </>
              ) : (
                "○ Polling every 3s"
              )}
            </span>
            {verified && (
              <Badge variant="success">Pera verified</Badge>
            )}
            {workerProfile.data && (
              <span>
                Accuracy {(workerProfile.data.accuracy_score * 100).toFixed(0)}%
              </span>
            )}
            {priceQuote.data && (
              <Badge variant="accent">
                Surge {priceQuote.data.surgeMultiplier}× · $
                {priceQuote.data.effectiveRateUsdcPerMin}/min
              </Badge>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <p className="font-mono text-sm font-semibold text-[var(--accent-2)]">
            Session: ${sessionEarnings.toFixed(2)} USDC
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleDisconnect}
              className="text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              Sign out
            </button>
            <Link href="/" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)]">
              Home
            </Link>
          </div>
        </div>
      </header>

      {stream.error && (
        <p className="mb-4 text-xs text-[var(--warning)]">{stream.error}</p>
      )}

      {claimedTask ? (
        <section className="mb-8 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/10 p-6">
          <h2 className="text-lg font-medium text-[var(--warning)]">Active task</h2>
          <div className="mt-3">
            <TaskCardContent task={claimedTask} />
          </div>
          <p className="mt-2 text-xs text-[var(--warning)]">
            Timer started · submit within {CLAIM_TIMEOUT_MINUTES} min
          </p>

          {payload?.options?.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {payload.options.map((opt: string) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSelectedOption(opt)}
                  className={`rounded-lg border px-3 py-2 text-sm transition-colors ${
                    selectedOption === opt
                      ? "border-[var(--accent)] bg-[var(--accent)] text-black"
                      : "border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]/50"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          ) : (
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Your answer..."
              rows={4}
              className="mt-4 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text)] placeholder-[var(--text-faint)]"
            />
          )}

          <Button
            onClick={handleSubmit}
            disabled={submitMutation.isPending || (!selectedOption && !answer.trim())}
            loading={submitMutation.isPending}
            className="mt-3"
          >
            {submitMutation.isPending ? "Submitting…" : "Submit & get paid"}
          </Button>
        </section>
      ) : (
        <section>
          <h2 className="mb-2 text-lg font-medium text-[var(--text)]">Open tasks</h2>
          <TaskTypeFilter selected={taskTypes} onChange={setTaskTypes} />

          {!stream.connected && paidTasksQuery.isLoading && (
            <p className="text-sm text-[var(--text-muted)]">Loading…</p>
          )}

          {tasks.length === 0 && (
            <p className="rounded-lg border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
              Waiting for paid tasks…
            </p>
          )}

          <ul className="flex flex-col gap-3">
            {tasks.map((task) => (
              <li
                key={task.id}
                className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <TaskCardContent task={task} />
                <Button
                  onClick={() => handleClaim(task)}
                  disabled={claimMutation.isPending}
                  loading={claimMutation.isPending}
                  variant="primary"
                  size="sm"
                >
                  Claim
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

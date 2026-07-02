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

export default function DashboardPage() {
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
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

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
      setErrorMessage("");
    },
    onError: (error) => setErrorMessage(error.message),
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

      setSuccessMessage(
        `Paid $${earned.toFixed(2)} USDC for ${billed} min${txPart}${goldPart}`,
      );
      setClaimedTask(null);
      setAnswer("");
      setSelectedOption("");
      void utils.task.getPaid.invalidate();
      void utils.worker.profile.invalidate();
    },
    onError: (error) => setErrorMessage(error.message),
  });

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  function handleClaim(task: PaidTask) {
    setSuccessMessage("");
    setErrorMessage("");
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
          <h1 className="text-2xl font-semibold text-zinc-900">Live queue</h1>
          <p className="mt-1 font-mono text-xs text-zinc-500">{workerAddress}</p>
          <div className="mt-1 flex flex-wrap gap-2 text-xs text-zinc-400">
            <span>{stream.connected ? "● Live (SSE)" : "○ Polling every 3s"}</span>
            {verified && (
              <span className="rounded bg-green-100 px-1.5 text-green-700">
                Pera verified
              </span>
            )}
            {workerProfile.data && (
              <span>
                Accuracy {(workerProfile.data.accuracy_score * 100).toFixed(0)}%
              </span>
            )}
            {priceQuote.data && (
              <span className="rounded bg-blue-50 px-1.5 text-blue-700">
                Surge {priceQuote.data.surgeMultiplier}× · $
                {priceQuote.data.effectiveRateUsdcPerMin}/min
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <p className="font-mono text-sm font-semibold text-green-700">
            Session: ${sessionEarnings.toFixed(2)} USDC
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleDisconnect}
              className="text-sm text-zinc-500 hover:text-zinc-700"
            >
              Sign out
            </button>
            <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-700">
              Home
            </Link>
          </div>
        </div>
      </header>

      {stream.error && (
        <p className="mb-4 text-xs text-amber-600">{stream.error}</p>
      )}

      {errorMessage && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          {successMessage}
        </div>
      )}

      {claimedTask ? (
        <section className="mb-8 rounded-xl border border-amber-200 bg-amber-50 p-6">
          <h2 className="text-lg font-medium text-amber-900">Active task</h2>
          <div className="mt-3">
            <TaskCardContent task={claimedTask} />
          </div>
          <p className="mt-2 text-xs text-amber-700">
            Timer started · submit within {CLAIM_TIMEOUT_MINUTES} min
          </p>

          {payload?.options?.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {payload.options.map((opt: string) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSelectedOption(opt)}
                  className={`rounded-lg border px-3 py-2 text-sm ${
                    selectedOption === opt
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-amber-300 bg-white text-amber-900"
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
              className="mt-4 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm"
            />
          )}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={
              submitMutation.isPending || (!selectedOption && !answer.trim())
            }
            className="mt-3 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-500 disabled:opacity-50"
          >
            {submitMutation.isPending ? "Submitting…" : "Submit & get paid"}
          </button>
        </section>
      ) : (
        <section>
          <h2 className="mb-2 text-lg font-medium text-zinc-800">Open tasks</h2>
          <TaskTypeFilter selected={taskTypes} onChange={setTaskTypes} />

          {!stream.connected && paidTasksQuery.isLoading && (
            <p className="text-sm text-zinc-500">Loading…</p>
          )}

          {tasks.length === 0 && (
            <p className="rounded-lg border border-dashed border-zinc-300 px-4 py-8 text-center text-sm text-zinc-500">
              Waiting for paid tasks…
            </p>
          )}

          <ul className="flex flex-col gap-3">
            {tasks.map((task) => (
              <li
                key={task.id}
                className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm sm:flex-row sm:items-start sm:justify-between"
              >
                <TaskCardContent task={task} />
                <button
                  type="button"
                  onClick={() => handleClaim(task)}
                  disabled={claimMutation.isPending}
                  className="shrink-0 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  Claim
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

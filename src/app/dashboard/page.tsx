"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { trpc } from "@/trpc/react";
import { ALGORAND_ADDRESS_REGEX, CLAIM_TIMEOUT_MINUTES } from "@/utils/constants";
import {
  TaskCardContent,
  type PaidTask,
} from "@/app/dashboard/_components/TaskCard";
import { useTaskStream } from "@/app/dashboard/_components/useTaskStream";

const WORKER_ADDRESS_KEY = "tempus_worker_address";

export default function DashboardPage() {
  const [workerAddress, setWorkerAddress] = useState("");
  const [addressInput, setAddressInput] = useState("");
  const [addressError, setAddressError] = useState("");
  const [claimedTask, setClaimedTask] = useState<PaidTask | null>(null);
  const [answer, setAnswer] = useState("");
  const [selectedOption, setSelectedOption] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const utils = trpc.useUtils();
  const stream = useTaskStream<PaidTask>(Boolean(workerAddress) && !claimedTask);

  const paidTasksQuery = trpc.task.getPaid.useQuery(
    { workerAddress },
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
      setSuccessMessage(
        `Paid $${earned.toFixed(2)} USDC for ${billed} min${txPart}${goldPart}`,
      );
      setClaimedTask(null);
      setAnswer("");
      setSelectedOption("");
      void utils.task.getPaid.invalidate();
    },
    onError: (error) => setErrorMessage(error.message),
  });

  useEffect(() => {
    const stored = localStorage.getItem(WORKER_ADDRESS_KEY);
    if (stored) {
      setWorkerAddress(stored);
      setAddressInput(stored);
    }
  }, []);

  function saveWorkerAddress() {
    const trimmed = addressInput.trim().toUpperCase();
    if (!ALGORAND_ADDRESS_REGEX.test(trimmed)) {
      setAddressError("Enter a valid 58-character Algorand address");
      return;
    }
    localStorage.setItem(WORKER_ADDRESS_KEY, trimmed);
    setWorkerAddress(trimmed);
    setAddressError("");
    setErrorMessage("");
  }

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

  const payload =
    claimedTask &&
    (typeof claimedTask.payload === "string"
      ? JSON.parse(claimedTask.payload)
      : claimedTask.payload);

  if (!workerAddress) {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-6 p-8">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Worker setup</h1>
          <p className="mt-2 text-sm text-zinc-600">
            Paste your Algorand wallet address. You earn USDC per minute of work.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="address" className="text-sm font-medium text-zinc-700">
            Algorand address
          </label>
          <input
            id="address"
            type="text"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            placeholder="58-character address"
            className="rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm"
          />
          {addressError && <p className="text-sm text-red-600">{addressError}</p>}
        </div>
        <button
          type="button"
          onClick={saveWorkerAddress}
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        >
          Start earning
        </button>
        <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-700">
          ← Home
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-3xl p-8">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Live queue</h1>
          <p className="mt-1 font-mono text-xs text-zinc-500">{workerAddress}</p>
          <p className="mt-1 text-xs text-zinc-400">
            {stream.connected ? "● Live (SSE)" : "○ Polling every 3s"}
          </p>
        </div>
        <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-700">
          Home
        </Link>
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
              submitMutation.isPending ||
              (!selectedOption && !answer.trim())
            }
            className="mt-3 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-500 disabled:opacity-50"
          >
            {submitMutation.isPending ? "Submitting…" : "Submit & get paid"}
          </button>
        </section>
      ) : (
        <section>
          <h2 className="mb-4 text-lg font-medium text-zinc-800">Open tasks</h2>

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
                className="flex items-start justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm"
              >
                <TaskCardContent task={task} />
                <button
                  type="button"
                  onClick={() => handleClaim(task)}
                  disabled={claimMutation.isPending}
                  className="shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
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

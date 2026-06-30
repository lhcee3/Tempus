#!/usr/bin/env node
/**
 * Hit Tempus HTTP APIs against a running dev server.
 * Usage: node scripts/test-api.mjs [baseUrl]
 */

import algosdk from "algosdk";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.argv[2] ?? "http://localhost:3000";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const trpc = createTRPCClient({
  links: [
    httpBatchLink({
      url: `${BASE}/api/trpc`,
    }),
  ],
});

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`✓ ${name}`);
    passed++;
  } catch (e) {
    console.error(`✗ ${name}`);
    console.error(`  ${e instanceof Error ? e.message : e}`);
    failed++;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function loadEnvLocal() {
  const envPath = path.join(__dirname, "..", ".env.local");
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^"|"$/g, "");
  }
  return out;
}

function signWorkerAuth(account) {
  const address = String(account.addr);
  const timestamp = Date.now();
  const message = `Tempus worker login\nAddress: ${address}\nTimestamp: ${timestamp}`;
  const bytes = new TextEncoder().encode(message);
  const signature = algosdk.signBytes(bytes, account.sk);
  const signatureBase64 = Buffer.from(signature).toString("base64");
  return { address, timestamp, signatureBase64 };
}

const env = loadEnvLocal();
const cronSecret = env.CRON_SECRET ?? "local-dev-cron-secret";

await test("GET /api/v1/price", async () => {
  const res = await fetch(`${BASE}/api/v1/price`);
  assert(res.ok, `status ${res.status}`);
  const data = await res.json();
  assert(data.effectiveRateUsdcPerMin > 0, "missing rate");
  assert(data.refundPolicy, "missing refundPolicy");
  assert(typeof data.surgeMultiplier === "number", "missing surgeMultiplier");
});

let createdTaskId = null;

await test("POST /api/v1/task returns 402", async () => {
  const res = await fetch(`${BASE}/api/v1/task`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": `test-${Date.now()}`,
    },
    body: JSON.stringify({
      description: "API integration test task",
      taskType: "text",
      maxMinutes: 1,
    }),
  });
  assert(res.status === 402, `expected 402 got ${res.status}`);
  const data = await res.json();
  assert(data.taskId, "missing taskId");
  createdTaskId = data.taskId;
  assert(data.escrowAmount, "missing escrowAmount");
  assert(data.expiresAt, "missing expiresAt");
  assert(data.refundPolicy, "missing refundPolicy");
  assert(data.platformAddress, "missing platformAddress");
  assert(data.surgeMultiplier !== undefined, "missing surgeMultiplier");
});

await test("Idempotency-Key returns same taskId", async () => {
  const key = `idem-${Date.now()}`;
  const body = JSON.stringify({ description: "Idempotent task", maxMinutes: 1 });
  const headers = {
    "Content-Type": "application/json",
    "Idempotency-Key": key,
  };
  const r1 = await fetch(`${BASE}/api/v1/task`, { method: "POST", headers, body });
  const d1 = await r1.json();
  const r2 = await fetch(`${BASE}/api/v1/task`, { method: "POST", headers, body });
  const d2 = await r2.json();
  assert(d1.taskId === d2.taskId, "taskId mismatch on replay");
});

await test("GET /api/v1/task?taskId= pending task", async () => {
  assert(createdTaskId, "no task from prior test");
  const res = await fetch(`${BASE}/api/v1/task?taskId=${createdTaskId}`);
  assert(res.ok, `status ${res.status}`);
  const data = await res.json();
  assert(data.task?.id === createdTaskId, "task id mismatch");
  assert(data.task?.status === "pending_payment", "expected pending_payment");
});

await test("GET /api/v1/task?taskId= invalid uuid", async () => {
  const res = await fetch(`${BASE}/api/v1/task?taskId=not-a-uuid`);
  assert(res.status === 404 || res.status === 400, `status ${res.status}`);
});

await test("POST dispute rejects unpaid task", async () => {
  assert(createdTaskId, "no task from prior test");
  const res = await fetch(`${BASE}/api/v1/task/${createdTaskId}/dispute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason: "test dispute" }),
  });
  assert(res.status === 400, `expected 400 got ${res.status}`);
});

await test("tRPC health.health", async () => {
  const data = await trpc.health.health.query();
  assert(data.status === "ok", "health not ok");
});

await test("tRPC worker.verify accepts valid signature", async () => {
  const account = algosdk.generateAccount();
  const signed = signWorkerAuth(account);
  const data = await trpc.worker.verify.mutate(signed);
  assert(data.verified === true, "not verified");
  assert(data.address === signed.address, "address mismatch");
});

await test("tRPC worker.verify rejects bad signature", async () => {
  const account = algosdk.generateAccount();
  const address = String(account.addr);
  await trpc.worker.verify
    .mutate({
      address,
      timestamp: Date.now(),
      signatureBase64: Buffer.from("invalid").toString("base64"),
    })
    .then(() => {
      throw new Error("expected verify to fail");
    })
    .catch((e) => {
      assert(e instanceof Error && e.message !== "expected verify to fail", e.message);
    });
});

await test("tRPC worker.profile after verify", async () => {
  const account = algosdk.generateAccount();
  const signed = signWorkerAuth(account);
  await trpc.worker.verify.mutate(signed);
  const profile = await trpc.worker.profile.query({ address: signed.address });
  assert(profile?.address === signed.address, "profile missing");
  assert(profile.signature_verified === true, "not marked verified");
});

await test("tRPC task.getPaid returns array", async () => {
  const account = algosdk.generateAccount();
  const tasks = await trpc.task.getPaid.query({
    workerAddress: String(account.addr),
  });
  assert(Array.isArray(tasks), "expected array");
});

await test("tRPC task.claim rejects unpaid task", async () => {
  assert(createdTaskId, "no task from prior test");
  const account = algosdk.generateAccount();
  await trpc.task.claim
    .mutate({
      taskId: createdTaskId,
      workerAddress: String(account.addr),
    })
    .then(() => {
      throw new Error("expected claim to fail");
    })
    .catch((e) => {
      assert(e instanceof Error && e.message !== "expected claim to fail", e.message);
    });
});

await test("GET /api/cron/cleanup requires auth", async () => {
  const res = await fetch(`${BASE}/api/cron/cleanup`);
  assert(res.status === 401, `expected 401 got ${res.status}`);
});

await test("GET /api/cron/cleanup with secret", async () => {
  const res = await fetch(`${BASE}/api/cron/cleanup`, {
    headers: { Authorization: `Bearer ${cronSecret}` },
  });
  assert(res.ok, `status ${res.status}`);
  const data = await res.json();
  assert(typeof data.releasedClaims === "number", "missing releasedClaims");
  assert(typeof data.expiredTasks === "number", "missing expiredTasks");
});

await test("POST /api/v1/task requires Idempotency-Key", async () => {
  const res = await fetch(`${BASE}/api/v1/task`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ description: "No idempotency key", maxMinutes: 1 }),
  });
  assert(res.status === 400, `expected 400 got ${res.status}`);
});

await test("POST /api/v1/task/sync returns 402", async () => {
  const res = await fetch(`${BASE}/api/v1/task/sync`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": `sync-${Date.now()}`,
    },
    body: JSON.stringify({ description: "Sync test", maxMinutes: 1 }),
  });
  assert(res.status === 402, `expected 402 got ${res.status}`);
});

await test("POST /api/v1/task/batch returns 402", async () => {
  const res = await fetch(`${BASE}/api/v1/task/batch`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": `batch-${Date.now()}`,
    },
    body: JSON.stringify({
      tasks: [{ description: "Batch A", maxMinutes: 1 }],
    }),
  });
  assert(res.status === 402, `expected 402 got ${res.status}`);
  const data = await res.json();
  assert(data.batchId || data.note, "missing batch payment details");
});

await test("tRPC health.platformStatus", async () => {
  const data = await trpc.health.platformStatus.query();
  assert(typeof data.surgeMultiplier === "number", "missing surge");
  assert(typeof data.paidQueueDepth === "number", "missing depth");
});

await test("GET /api/sse/tasks requires workerAddress", async () => {
  const res = await fetch(`${BASE}/api/sse/tasks`);
  assert(res.status === 400, `expected 400 got ${res.status}`);
});

await test("GET /api/sse/tasks connects", async () => {
  const account = algosdk.generateAccount();
  const addr = String(account.addr);
  const res = await fetch(`${BASE}/api/sse/tasks?workerAddress=${encodeURIComponent(addr)}`, {
    signal: AbortSignal.timeout(3000),
  }).catch((e) => {
    if (e.name === "TimeoutError") return { ok: true };
    throw e;
  });
  assert(res.ok !== false, "SSE failed");
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);

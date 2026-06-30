# 03 - Code Verification & Tests

> Goal: prove the codebase (including the plan 02 fixes) is type-safe, lint-clean,
> unit-tested, and builds for production. This is the green gate before any
> on-chain validation (plan 04) or deploy (plan 05).

**Prerequisites:** Plans [00](00-overview.md), [01](01-environment-and-blockchain-setup.md),
[02](02-blockchain-architecture-audit.md) complete.

**Files to read first:**
- `package.json` (scripts), `vitest.config.ts`, `src/__tests__/setup.ts`
- `src/__tests__/helpers/mockDb.ts` (how the DB is mocked in tests)
- Existing tests for style: `src/__tests__/flow.test.ts`,
  `src/__tests__/billing.test.ts`, `src/__tests__/consensus.test.ts`

---

## Step 1 - TypeScript typecheck

```bash
cd /Volumes/Zeto/tempus/tempus-app
npx tsc --noEmit
```

**Expected:** no errors. The repo uses strict TS and Next 16 + React 19 types.

**If it fails:** fix the types where your plan 02 edits introduced them. Do not
loosen `tsconfig.json` (no `any` floods, no `// @ts-ignore` unless truly
unavoidable and commented with why).

**Done when:** `tsc --noEmit` exits 0.

---

## Step 2 - Lint

```bash
npm run lint
```

(Equivalent to `eslint` with `eslint-config-next`.)

**Expected:** no errors. Warnings should be reviewed; fix any you introduced.

**Done when:** lint exits 0 (or only pre-existing, unrelated warnings remain).

---

## Step 3 - Unit tests (Vitest, mocked DB + Algorand)

```bash
npm test
```

This runs `vitest run` over `src/__tests__/`. These are fully mocked (no network,
no real DB, no real chain) — they must pass deterministically and fast.

**Expected:** all tests pass, including the new tests added in plan 02:
- `verifyPaymentRetry.test.ts` (indexer lag retry)
- `batchPayment.test.ts` (2-task batch verifies; second verify no-op)
- `payoutOutboxOptin.test.ts` (payout failure -> outbox -> dead_letters; then success)
- `getResultLeak.test.ts` (no `gold_answer` in agent-facing result)
- plus the existing suites (flow, billing, consensus, goldTasks, moderation,
  walletAuth, workerReputation, answerSchemas, taskRouter, dashboard).

**Done when:** `npm test` reports 0 failed.

---

## Step 4 - Writing the new tests (if plan 02 left them as TODO)

If the audit fixes were made but their tests were not yet written, add them here.
Match the existing patterns exactly.

### How the mock DB works

Read `src/__tests__/helpers/mockDb.ts` first. It provides a tagged-template `sql`
stand-in that records/serves rows so `TaskService` can run without Postgres.
Reuse it; do not invent a new mock.

### Mocking Algorand

The existing tests mock `src/server/services/algorand.ts`. Use `vi.mock` to stub
`verifyPayment` / `sendPayout`. Example shape:

```ts
import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("@/server/services/algorand", () => ({
  verifyPayment: vi.fn(),
  sendPayout: vi.fn(),
  getUsdcAssetId: () => 10458941,
  getPlatformAccount: () => ({ addr: "PLATFORM", sk: new Uint8Array() }),
  getAlgonodeBaseUrl: () => "https://testnet-idx.algonode.cloud",
}));
```

### Test for Item 1 (indexer retry) — mock `fetch`, not the module

Item 1 lives *inside* `algorand.ts`, so test the real function with a mocked
global `fetch`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

beforeEach(() => vi.restoreAllMocks());

it("retries the indexer until the tx is found", async () => {
  const valid = {
    transaction: {
      "tx-type": "axfer",
      note: Buffer.from("TASK_ID").toString("base64"),
      "asset-transfer-transaction": {
        receiver: process.env.PLATFORM_ADDRESS, // set in setup or stub env
        amount: 10000, // 0.01 USDC in micro units
        "asset-id": 10458941,
      },
    },
    "confirmed-round": 42,
  };
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 404 })
    .mockResolvedValueOnce({ ok: false, status: 404 })
    .mockResolvedValueOnce({ ok: true, json: async () => valid });
  vi.stubGlobal("fetch", fetchMock);

  const { verifyPayment } = await import("@/server/services/algorand");
  const ok = await verifyPayment("TXID", "TASK_ID", 0.01);
  expect(ok).toBe(true);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
```

> Note: `verifyPayment` reads `env.PLATFORM_ADDRESS`. The test setup must provide a
> valid env (see `src/__tests__/setup.ts`); if env is loaded from `process.env`,
> stub `PLATFORM_ADDRESS` to match the mock `receiver`. Keep retry `attempts`/
> `delayMs` small (or use `vi.useFakeTimers()`) so the test is fast.

### Tests for Items 2, 3, 5 — use the mock DB + mocked algorand module

Follow `flow.test.ts` for wiring `createTaskService(mockSql)` and asserting on the
recorded SQL/rows. Assert:
- Item 2: both batch tasks end `paid`; second `verifyBatchPayment` throws NOT_FOUND.
- Item 3: `sendPayout` throwing -> outbox row created (no throw); after
  `MAX_ATTEMPTS`, a `dead_letters` row exists.
- Item 5: public result object has no `gold_answer` / `payment_tx_id` keys.

**Done when:** all four new tests exist, are deterministic, and pass with `npm test`.

---

## Step 5 - Production build

```bash
npm run build
```

This runs `next build` (Next.js 16). It compiles all routes, type-checks, and
catches server/client boundary errors (e.g. importing `src/server/*` into a
client component).

**Expected:** build completes with no errors. Route list should include the v1
API routes, `/api/sse/tasks`, `/api/cron/cleanup`, `/api/trpc/[trpc]`, and pages
`/`, `/dashboard`, `/status`, `/docs`.

**If it fails:**
- "You're importing a component that needs X" or server-only import errors -> a
  server module leaked into a client component. Keep `src/server/*` out of files
  with `"use client"`.
- Env errors at build time -> `src/server/env.ts` runs on import; ensure build env
  has the required vars (or that env is only accessed at request time). For Vercel
  this matters in plan 05.

**Done when:** `npm run build` exits 0.

---

## Step 6 - Optional: live API harness sanity (local)

`scripts/test-api.mjs` hits a **running** dev server (not part of `npm test`).
This is exercised fully in plan 06 against the deployed URL, but you can smoke it
locally now:

```bash
# terminal 1
npm run dev
# terminal 2
npm run test:api
```

**Expected:** the 20+ HTTP/tRPC assertions pass (402 flows, idempotency, worker
verify, cron auth, SSE). These do not require on-chain funds because they stop at
the 402 / unpaid stage. Real payment is validated in plan 04.

**Done when:** `npm run test:api` reports `0 failed` (or note which require a paid
task — those belong to plan 04).

---

## Verification checklist

- [ ] `npx tsc --noEmit` -> 0 errors.
- [ ] `npm run lint` -> clean.
- [ ] `npm test` -> 0 failed, including the 4 new audit tests.
- [ ] `npm run build` -> 0 errors, all routes present.
- [ ] (optional) `npm run test:api` -> passes against local dev server.

---

## Rollback / if it fails

- A failing unit test after a plan 02 fix usually means the fix changed a shape
  the test asserts. Decide whether the test or the fix is wrong; update the
  correct one. Do not delete tests to make the suite green.
- If `next build` fails only on env access, defer env reads to request handlers or
  ensure the build environment has placeholder-valid env vars (the same shape
  `src/server/env.ts` requires). Plan 05 sets real env on Vercel.
- Keep changes minimal: if a fix causes cascading type/lint churn, reconsider the
  fix's blast radius before expanding it.

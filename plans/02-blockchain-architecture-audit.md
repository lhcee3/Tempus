# 02 - Blockchain Architecture Audit (make the on-chain path airtight)

> Goal: review and harden every place where Tempus touches Algorand or money so
> the demo cannot fail or lose funds. Each item below has: what it is, where it
> lives, the risk, the minimal fix, and a test that proves the fix. Apply the
> fixes that are real bugs; for items marked "verify", confirm the behavior and
> document it.

**Prerequisites:** Plans [00](00-overview.md) and
[01](01-environment-and-blockchain-setup.md) complete.

**Files to read first (in this order):**
- `src/server/services/algorand.ts` — `verifyPayment`, `sendPayout`
- `src/server/services/taskService.ts` — `verifyPayment`, `verifyBatchPayment`,
  `finalizeSubmission`, `getResult`, `disputeTask`
- `src/server/services/payoutOutbox.ts` — `sendOrEnqueue`, `processOutbox`
- `src/server/db/schema.sql` (unique index lines 46-48) and
  `src/server/db/migrations/004_phases_3_6.sql` (`batch_id`)
- `src/server/payments/x402.ts` — the 402 contract
- `src/utils/constants.ts` — asset ids, `MINIMUM_BILLABLE_SECONDS`

> Convention: keep changes surgical. Do not refactor working code. Add tests in
> `src/__tests__/` following the existing style (see `flow.test.ts`,
> `billing.test.ts`, helper `src/__tests__/helpers/mockDb.ts`). Plan 03 runs the
> whole suite.

---

## Audit item summary

| # | Item | Severity | Action |
|---|------|----------|--------|
| 1 | Indexer lag in `verifyPayment` | High (demo-breaking) | Fix: bounded retry |
| 2 | Batch `payment_tx_id` uniqueness conflict | High (batch broken) | Fix |
| 3 | Worker USDC opt-in / payout failure path | Medium | Verify + improve error |
| 4 | Payout confirmation latency inside submit | Medium | Verify + document |
| 5 | `getResult` leaks `gold_answer` to agents | Medium (integrity) | Fix |
| 6 | Amount precision / exact-match equality | Low | Verify + document |
| 7 | Replay / double-spend protection | Verify | Document as safe |
| 8 | Platform fee/min-balance headroom | Low | Verify |

---

## Item 1 - Indexer lag in `verifyPayment` (HIGH, demo-breaking)

**Where:** `src/server/services/algorand.ts`, `verifyPayment()` (~lines 56-107).
It does a single `fetch` to the AlgoNode **indexer**
(`/v2/transactions/{txId}`) and returns `false` if the response is not `ok`.

**Risk:** The indexer lags the chain by a few seconds. In the x402 flow the agent
pays and immediately retries the `POST` with the tx id. If the indexer has not
ingested the transaction yet, `verifyPayment` returns `false` and the agent sees
"Payment verification failed", even though payment succeeded. This directly breaks
the "<10s round trip" demo.

**Fix (minimal):** wrap the indexer lookup in a bounded retry with a short delay.
Keep all existing strict checks (tx-type `axfer`, receiver == platform, asset id,
exact amount, note == expected, `confirmed-round` > 0). Only the "transaction not
found yet" / network-error case should retry; a transaction that is found but
fails a check should fail immediately (no point retrying).

Sketch:

```ts
async function fetchIndexerTx(txId: string, attempts = 6, delayMs = 1500) {
  const url = `${getAlgonodeBaseUrl()}/v2/transactions/${txId}`;
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url);
    if (res.ok) return (await res.json()) as IndexerTransactionResponse;
    if (res.status !== 404) {
      // transient (e.g. 429/5xx) -> wait and retry; 404 also means "not indexed yet"
    }
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return null; // not found after all attempts
}
```

Then in `verifyPayment`, call `fetchIndexerTx`; if it returns `null`, return
`false`; otherwise run the existing field checks unchanged. Total wait budget
~9s (6 x 1.5s) sits comfortably inside the sync endpoint timeout and the demo
window.

**Optional hardening (only if time permits):** also accept confirmation via algod
(`/v2/transactions/pending/{txId}` then a balance/round check). Not required for
demo; the indexer retry is enough.

**Test:** `src/__tests__/verifyPaymentRetry.test.ts` — mock `global.fetch`:
- First 2 calls return `{ ok: false, status: 404 }`, 3rd returns a valid axfer
  matching receiver/asset/amount/note with `confirmed-round > 0` -> expect
  `verifyPayment` to resolve `true`.
- All calls 404 -> expect `false`.
- Found but wrong amount -> expect `false` and that no extra retries happened.
Use a small `attempts`/`delayMs` via constants or fake timers to keep the test
fast.

**Done when:** the test passes and a slow-indexer scenario verifies successfully.

---

## Item 2 - Batch `payment_tx_id` uniqueness conflict (HIGH, batch is broken)

**Where:**
- `src/server/services/taskService.ts`, `verifyBatchPayment()` (~lines 719-754)
  sets `payment_tx_id = ${txId}` on **every** task in the batch.
- `src/server/db/schema.sql` lines 46-48 define
  `CREATE UNIQUE INDEX idx_tasks_payment_tx_id ON tasks (payment_tx_id) WHERE payment_tx_id IS NOT NULL`.

**Risk:** A single on-chain payment funds a whole batch (note == `batchId`), so
all tasks share one `txId`. Writing the same `payment_tx_id` to 2+ rows violates
the unique index — the second `UPDATE` throws, leaving the batch half-paid and
returning a 400. Any batch of 2+ tasks fails. (A 1-task batch happens to work,
which is why the existing 402 test passes — it never actually pays.)

**Decision — pick ONE (recommended: A):**

- **Option A (recommended, no schema change):** keep the unique index (it protects
  single-task replay). For batches, store the shared tx id in a non-unique column
  and only set `payment_tx_id` on the first task (or none). Concretely:
  - Add a migration `005_batch_payment.sql`:
    `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS batch_payment_tx_id TEXT;`
  - In `verifyBatchPayment`, set `status='paid'` and
    `batch_payment_tx_id = ${txId}` for all tasks; do **not** write
    `payment_tx_id` for batch tasks. Replay protection for batches comes from the
    `WHERE status='pending_payment'` guard plus an idempotency check on the
    `(batchId, txId)` pair (the batch only flips pending->paid once).
- **Option B:** make the unique index partial so it ignores batch tasks:
  `... WHERE payment_tx_id IS NOT NULL AND batch_id IS NULL`. Then keep writing
  `payment_tx_id` on every batch row. Simpler code, but weakens replay protection
  for batches (same txid could be reused across batches unless you also guard on
  status). If you choose this, add a guard so a batch can only be verified once.

**Replay note for batches:** whichever option, ensure a batch cannot be paid
twice with the same or a different txid. The `WHERE batch_id = ${batchId} AND
status = 'pending_payment'` filter already makes the second verify a no-op
(returns NOT_FOUND because nothing is pending). Confirm and rely on that.

**Test:** `src/__tests__/batchPayment.test.ts` using the mock DB:
- Create 2 tasks under one `batchId`, call `verifyBatchPayment(batchId, txId)`
  with `algorand.verifyPayment` mocked to `true`.
- Expect both tasks transition to `paid` with no uniqueness error, and the
  returned `taskIds` has length 2.
- Call `verifyBatchPayment(batchId, txId)` again -> expect it throws NOT_FOUND
  (already paid; no double credit).

**Done when:** a 2-task batch verifies successfully and a second verify is a safe
no-op; the test passes.

---

## Item 3 - Worker USDC opt-in / payout failure path (MEDIUM, verify + improve)

**Where:** `src/server/services/algorand.ts` `sendPayout()` (~lines 113-136), and
`src/server/services/payoutOutbox.ts` `sendOrEnqueue()` / `processOutbox()`.

**Risk:** If a worker wallet is not opted into USDC, the `sendPayout` asset
transfer fails on-chain. Today `sendOrEnqueue` catches the error and enqueues to
the outbox; `processOutbox` retries up to `MAX_ATTEMPTS` (5) then writes to
`dead_letters`. That is safe (no funds lost), but the worker has no idea why they
were not paid.

**Verify:** confirm the catch-and-enqueue path works (covered by item 3 test).

**Improve (small, recommended):** when a payout repeatedly fails, surface a clear
reason. Two light touches:
- In `processOutbox`, the `last_error` already stores the message — ensure the
  worker dashboard / `/status` can show "payout pending: opt into USDC". (No code
  change required if `/status` already reads `dead_letters`; just confirm.)
- Optionally, in the worker submit response or dashboard, show a one-time
  reminder: "Make sure your wallet has opted into USDC (asset 10458941) to receive
  payment." This is a UI string, not on-chain logic.

**Test:** `src/__tests__/payoutOutboxOptin.test.ts`:
- Mock `algorand.sendPayout` to throw (simulating not-opted-in) -> `sendOrEnqueue`
  returns an `outboxId` and inserts a `pending`/`failed` outbox row (no throw to
  caller).
- Run `processOutbox` with the mock still throwing until `attempts` reaches
  `MAX_ATTEMPTS` -> expect a `dead_letters` row is written.
- Then mock `sendPayout` to succeed and run `processOutbox` once more on a fresh
  pending row -> expect status `confirmed` and the task moves to `completed`.

**Done when:** the failure path is proven non-destructive and a dead-letter is
recorded after max attempts.

---

## Item 4 - Payout confirmation latency inside submit (MEDIUM, verify + document)

**Where:** `src/server/services/taskService.ts` `finalizeSubmission()` calls
`sendOrEnqueue` which, for instant payout (`reviewWindowSeconds = 0`), calls
`algorand.sendPayout` -> `algosdk.waitForConfirmation(..., 4)` **synchronously**
inside the worker's submit request.

**Risk:** Algorand testnet rounds are ~2.8s, so waiting up to 4 rounds adds
roughly 3-12s to the submit response. For the "<10s end-to-end" demo this is the
single biggest latency. It is correct (worker really is paid before the response),
just slow.

**Verify + document (no code change required for demo):**
- Confirm `reviewWindowSeconds` defaults to `0` (instant payout) — see
  `createTask` (`input.reviewWindowSeconds ?? 0`). Good for demo.
- Document in `DEMO.md` / plan 06 that the submit call legitimately takes a few
  seconds because it waits for on-chain payout confirmation, and that this is the
  payout, not a bug.

**Optional (only if the demo must be snappier, do NOT do for the hackathon unless
asked):** return immediately after enqueuing and let the cron/outbox confirm,
showing the worker "payout sent" optimistically. This trades the strong
"paid-before-response" guarantee for speed; keep the current behavior for the
demo because "worker is paid the instant they submit" is the pitch.

**Done when:** timing is understood and documented; no regression introduced.

---

## Item 5 - `getResult` leaks `gold_answer` and internals to agents (MEDIUM)

**Where:** `src/server/services/taskService.ts` `getResult()` (~lines 200-219)
does `SELECT *` and spreads the whole task row. This is returned by the agent-
facing `GET /api/v1/task?taskId=` (`src/app/api/v1/task/route.ts`).

**Risk:** The response includes `gold_answer` (the secret answer used to grade
workers), `payment_tx_id`, `payer_address`, and other internal fields. Leaking
`gold_answer` lets a caller learn which queue items are gold and their answers,
defeating the trust system. Leaking payment internals is poor hygiene.

**Fix (minimal):** project an explicit, safe field set for the public result.
Either:
- Change the agent GET route to return a whitelisted shape (id, status,
  task_type, description, worker answer via `displayAnswer`, billed_minutes,
  final_amount, refund_amount, refunded, consensus fields, timestamps), or
- Add a `getPublicResult()` method on `TaskService` that returns only safe fields
  and call it from the REST route; keep `getResult()` for internal/tRPC use but
  also strip `gold_answer` there (gold tasks should never be agent-visible
  anyway).

At minimum, **never** include `gold_answer` in any agent-facing response.

**Test:** `src/__tests__/getResultLeak.test.ts`:
- Seed a task row that has a `gold_answer` set, call the public result path,
  assert the returned object has no `gold_answer` key (and no `payment_tx_id`).

**Done when:** agent-facing task results contain no `gold_answer` / payment
secrets; the test passes.

---

## Item 6 - Amount precision and exact-match equality (LOW, verify + document)

**Where:** `src/server/services/algorand.ts` compares
`transfer.amount !== Math.round(expectedAmount * 1e6)` (exact micro-USDC match).
`escrow_amount` is `DOUBLE PRECISION`. Surge and escrow are computed with
`Math.round(... * 1_000_000) / 1_000_000` in `taskService.createTask`.

**Risk:** Exact equality means an agent that under- or over-pays by any amount is
rejected. Floating-point could in theory produce a 1-micro-unit mismatch between
the 402's `escrowAmount` and the verifier's `expectedAmount`, but since both come
from the same stored `escrow_amount`, they round identically. Low risk.

**Verify + document:**
- Confirm the 402's `escrowAmount` and the value passed to `verifyPayment`
  (`task.escrow_amount`) are the same stored number. They are.
- Document in `DEMO.md`/SDK usage that the agent MUST send exactly the
  `escrowAmount` from the 402 (no rounding, no tip), and that surge is locked at
  task-creation time (so a later surge change does not affect an already-quoted
  task).

**Optional:** if you want tolerance, accept `transfer.amount >= expectedMicro`
(agent may overpay; treat excess as part of escrow to be refunded). Only do this
if a real over/under-pay issue appears in plan 04. Keep strict equality for the
demo.

**Done when:** behavior confirmed and documented.

---

## Item 7 - Replay / double-spend protection (VERIFY, document as safe)

**Where:** `verifyPayment` requires `note == taskId`; `taskService.verifyPayment`
sets `payment_tx_id` guarded by the unique index `idx_tasks_payment_tx_id`, and
only transitions `WHERE status = 'pending_payment'`.

**Why it is safe (document this):**
- A given on-chain tx has note == one specific `taskId`, so it can only satisfy
  verification for that one task.
- The unique index prevents the same `payment_tx_id` from being attached to two
  single tasks.
- The `status = 'pending_payment'` guard makes re-verifying the same task a no-op.

**Verify:** add/confirm a test that calling `verifyPayment(taskId, txId)` twice
only credits once and the second call errors/bad-requests (the existing flow test
likely covers part of this — confirm in plan 03). Ensure the batch path (item 2)
has equivalent once-only protection.

**Done when:** replay protection is covered by a test and documented.

---

## Item 8 - Platform fee / minimum-balance headroom (LOW, verify)

**Where:** every payout/refund is signed by the platform wallet, costing ~0.001
ALGO; holding USDC also requires the account to keep a minimum ALGO balance.

**Verify:**
- Platform wallet has comfortably more ALGO than min-balance + expected number of
  payouts (plan 01 funded ~10 ALGO — fine for a demo).
- Document that if the platform runs low on ALGO, all payouts fail into the outbox
  (item 3 path) until refunded with ALGO.

**Done when:** confirmed; note it in the runbook.

---

## Verification checklist for this plan

- [ ] Item 1: indexer retry implemented; `verifyPaymentRetry.test.ts` passes.
- [ ] Item 2: batch fix chosen + implemented (+ migration if Option A);
      `batchPayment.test.ts` passes (2-task batch verifies, second verify no-op).
- [ ] Item 3: payout failure path proven non-destructive; dead-letter test passes.
- [ ] Item 4: payout latency understood and documented (no regression).
- [ ] Item 5: `gold_answer`/payment secrets removed from agent-facing results;
      leak test passes.
- [ ] Item 6: exact-amount behavior documented; agent must send exact escrow.
- [ ] Item 7: replay/double-spend covered by a test and documented.
- [ ] Item 8: platform ALGO/USDC headroom confirmed.

> All new/changed tests are run as part of plan 03. Do not move to plan 04 until
> plan 03 is green.

---

## Rollback / if it fails

- If a fix breaks existing tests, prefer reverting that single fix and re-checking
  the assumption rather than editing many files. Each item is independent.
- If you added migration `005_batch_payment.sql`, it is additive
  (`ADD COLUMN IF NOT EXISTS`) and safe to re-run; verify with
  `\d tasks` / `information_schema.columns` that `batch_payment_tx_id` exists.
- Keep the unique index `idx_tasks_payment_tx_id` unless you deliberately chose
  Option B in item 2 — removing it weakens single-task replay protection.

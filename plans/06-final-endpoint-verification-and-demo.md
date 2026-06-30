# 06 - Final Endpoint Verification & Demo Rehearsal

> Goal: physically hit EVERY endpoint (REST + tRPC + SSE + cron) against the
> deployed app, confirm each returns the expected response, then rehearse the live
> demo end-to-end and run a final go/no-go. This is the last gate before showtime.

**Prerequisites:** Plans [00](00-overview.md)-[05](05-deploy-to-vercel.md)
complete and deployed. Wallets funded + opted-in. You have the deployed `BASE` URL.

**Files to read first:**
- `scripts/test-api.mjs` (the existing live HTTP/tRPC harness)
- `src/app/api/v1/*` route handlers (request/response shapes)
- `src/server/api/routers/*` (tRPC procedures)
- `DEMO.md` (the human script)

**Set your target once:**

```bash
BASE=https://<deployed-url>      # or http://localhost:3000 to dry-run locally
```

> Every check below lists the method, a sample request, and the expected result.
> Tick each box. "Unpaid" checks need no funds; "paid" checks reuse the helpers
> from plan 04 (`pay.mjs`). Run the whole thing once against the deployed URL.

---

## Part 1 - Automated harness (fastest first pass)

`scripts/test-api.mjs` already covers ~20 endpoint behaviors. Point it at the
deployed URL:

```bash
node scripts/test-api.mjs "$BASE"
```

Expected: `N passed, 0 failed`. It checks: `/api/v1/price`, `POST /api/v1/task`
(402 + idempotency + requires Idempotency-Key), `GET /api/v1/task`,
`/api/v1/task/sync` (402), `/api/v1/task/batch` (402), dispute rejects unpaid,
tRPC `health.health` / `health.platformStatus` / `worker.verify` (valid + bad
sig) / `worker.profile` / `task.getPaid` / `task.claim` (rejects unpaid), cron
auth (401 then 200), and SSE (400 without addr, connects with addr).

**Done when:** the harness reports 0 failed against `$BASE`.

> Note: the harness's `worker.verify` test generates a random account and signs
> locally, so it works without Pera. The `cron` test reads `CRON_SECRET` from
> `.env.local`; when testing the deployed URL, ensure that value matches the
> Vercel `CRON_SECRET`, or run the cron checks manually (Part 4) with the prod
> secret.

---

## Part 2 - REST endpoints (manual, with expected shapes)

### 2.1 `GET /api/v1/price`

```bash
curl -s "$BASE/api/v1/price" | jq
```

- [ ] 200; body has `baseRateUsdcPerMin`, `surgeMultiplier`,
  `effectiveRateUsdcPerMin`, `paidQueueDepth`, `avgPickupSeconds`,
  `activeWorkers`, `refundPolicy`, `minimumBillableSeconds: 15`.

### 2.2 `POST /api/v1/task` - missing Idempotency-Key -> 400

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$BASE/api/v1/task" \
  -H "Content-Type: application/json" -d '{"description":"x","maxMinutes":1}'
```

- [ ] 400.

### 2.3 `POST /api/v1/task` - create -> 402

```bash
curl -s -X POST "$BASE/api/v1/task" -H "Content-Type: application/json" \
  -H "Idempotency-Key: chk-$(date +%s)" \
  -d '{"description":"endpoint check","taskType":"text","maxMinutes":1,"payerAddress":"<AGENT_ADDRESS>"}' | jq
```

- [ ] 402; body has `taskId`, `escrowAmount`, `platformAddress` (== your platform),
  `usdcAssetId` (10458941), `network` (TESTNET), `note` (== taskId), `expiresAt`,
  `refundPolicy`. Response also carries a `Payment-Required` header.

### 2.4 `POST /api/v1/task` - idempotent replay returns same taskId

```bash
KEY=idem-$(date +%s)
B='{"description":"idem","maxMinutes":1}'
A1=$(curl -s -X POST "$BASE/api/v1/task" -H "Content-Type: application/json" -H "Idempotency-Key: $KEY" -d "$B" | jq -r .taskId)
A2=$(curl -s -X POST "$BASE/api/v1/task" -H "Content-Type: application/json" -H "Idempotency-Key: $KEY" -d "$B" | jq -r .taskId)
[ "$A1" = "$A2" ] && echo "OK same taskId" || echo "FAIL"
```

- [ ] Both calls return the same `taskId`.

### 2.5 `POST /api/v1/task` - paid retry -> 200 paid (PAID)

Reuse plan 04 Scenario A (create -> `pay.mjs` -> retry with `x-task-id` +
`x-payment-tx-id`).

- [ ] Returns `{ status: "paid", taskId }` after a real payment.

### 2.6 `GET /api/v1/task?taskId=`

```bash
curl -s "$BASE/api/v1/task?taskId=<TASK_ID>" | jq
```

- [ ] 200; body has `task` with `id`, `status`, and on completion `final_amount`,
  `refund_amount`, `refunded`. **Must NOT contain `gold_answer`** (plan 02 item 5).
- [ ] Invalid id: `GET /api/v1/task?taskId=not-a-uuid` -> 400 or 404.
- [ ] Missing id: `GET /api/v1/task` -> 400.

### 2.7 `POST /api/v1/task/sync` - 402 then blocking resolve (PAID)

- [ ] Unpaid create -> 402.
- [ ] Paid retry with headers + `timeoutSeconds` -> blocks, then
  `{ status: "completed", task, synced: true }` after a worker submits (or 408 on
  timeout).

### 2.8 `POST /api/v1/task/batch` - 402 with batch details (PAID for full)

```bash
curl -s -X POST "$BASE/api/v1/task/batch" -H "Content-Type: application/json" \
  -H "Idempotency-Key: batch-$(date +%s)" \
  -d '{"tasks":[{"description":"batch A","maxMinutes":1},{"description":"batch B","maxMinutes":1}]}' | jq
```

- [ ] 402; body has `batchId`, `note` (== batchId), total `escrowAmount`, and a
  `tasks[]` array with per-task `taskId`/`escrowAmount`.
- [ ] PAID: pay total escrow with note == batchId, then retry with `x-batch-id` +
  `x-payment-tx-id` -> 200 `{ status: "paid", batchId, taskIds: [.. length 2 ..] }`.
  (This exercises the plan 02 item 2 fix — a 2-task batch must NOT error on
  `payment_tx_id` uniqueness.)

### 2.9 `GET /api/v1/account/:payerAddress/spend`

```bash
curl -s "$BASE/api/v1/account/<AGENT_ADDRESS>/spend?days=1" | jq
```

- [ ] 200 with spend breakdown for that payer.
- [ ] Invalid address -> 400.

### 2.10 `POST /api/v1/task/:id/dispute`

- [ ] On an unpaid/non-`pending_review` task -> 400 ("Only tasks in pending_review
  can be disputed").
- [ ] PAID path (plan 04 Scenario F): on a `pending_review` task -> 200
  `{ status: "disputed", refundAmount, refundTxId }`, worker payout cancelled.

---

## Part 3 - tRPC endpoints (dashboard API)

tRPC is reached via `POST/GET $BASE/api/trpc/<procedure>`. Easiest is the typed
client (as `scripts/test-api.mjs` does). For manual checks you can use the client
in a quick Node REPL, or rely on Part 1's harness which already covers these.
Confirm each:

- [ ] `health.health` -> `{ status: "ok", timestamp }`.
- [ ] `health.platformStatus` -> `{ surgeMultiplier, paidQueueDepth, ... }`.
- [ ] `worker.verify` (valid Algorand-signed message) -> `{ verified: true, address }`.
- [ ] `worker.verify` (bad signature) -> throws UNAUTHORIZED.
- [ ] `worker.profile` after verify -> row with `signature_verified: true`.
- [ ] `task.getPaid` -> array (queue for a worker; honors task-type filter).
- [ ] `task.claim` on an unpaid task -> throws (CONFLICT/FORBIDDEN).
- [ ] `task.claim` (PAID, verified worker) -> `{ success: true, claimedAt, startedAt }`.
- [ ] `task.submit` (PAID claimed) -> `{ status, billedMinutes, finalAmount, ... }`.
- [ ] `task.getResult` -> task with submissions; no `gold_answer`.

> The full claim/submit happy path is best verified through the actual dashboard UI
> during the demo rehearsal (Part 5), which exercises `worker.verify`,
> `task.getPaid`, `task.claim`, and `task.submit` together.

---

## Part 4 - Streaming + cron

### 4.1 `GET /api/sse/tasks`

```bash
# missing workerAddress -> 400
curl -s -o /dev/null -w "%{http_code}\n" "$BASE/api/sse/tasks"
# with address -> streams (connection stays open; Ctrl-C after a few seconds)
curl -N "$BASE/api/sse/tasks?workerAddress=<WORKER_ADDRESS>"
```

- [ ] 400 without `workerAddress`.
- [ ] With a valid address: connection opens and streams `text/event-stream`
  events (task queue updates). New paid tasks appear here in near real time.

### 4.2 `GET /api/cron/cleanup`

```bash
# without auth -> 401
curl -s -o /dev/null -w "%{http_code}\n" "$BASE/api/cron/cleanup"
# with prod secret -> 200 JSON
curl -s "$BASE/api/cron/cleanup" -H "Authorization: Bearer <PROD_CRON_SECRET>" | jq
```

- [ ] 401 without the bearer token.
- [ ] 200 with the token; body `{ releasedClaims, expiredTasks, refundsQueued, outbox }`.

---

## Part 5 - Timed live demo rehearsal

The pitch is one continuous loop: an agent gets stuck, pays, a human answers, the
agent continues — all live, fast. Rehearse it until it is smooth.

### Setup before the audience

- Dev/prod app open to `/dashboard` on a phone with **Pera connected + verified**
  and the worker wallet **opted into USDC**.
- A second screen showing `/status` (live queue, surge) for visual effect.
- Agent terminal ready with the create -> pay -> sync commands (or the SDK
  `tempus.solve(...)`), `payerAddress` and `AGENT_MNEMONIC` set.
- Pre-flight: `curl $BASE/api/v1/price` returns ok; platform + agent + worker
  funded and opted-in (re-run plan 01 checklist).

### The script (target: tight, under the time you rehearse to)

```mermaid
sequenceDiagram
  participant A as Agent (terminal)
  participant T as Tempus (status screen)
  participant W as Human (you, on phone)
  A->>T: 1. POST /task/sync (stop-sign image)
  T-->>A: 402 payment required
  A->>A: 2. pay.mjs (USDC, note=taskId)
  A->>T: 3. retry sync with tx headers (blocks)
  Note over T: task appears in live queue (SSE) within ~1s
  W->>T: 4. claim + tap answer + submit
  T-->>A: 5. sync resolves: {answer, payoutTxId}
  Note over W: worker wallet receives USDC payout
```

1. Agent posts the stop-sign task via `/api/v1/task/sync` -> 402.
2. Agent pays USDC (note = taskId).
3. Agent retries sync (now blocking on the answer).
4. Task pops on the dashboard; the human (a judge!) taps the answer and submits.
5. The sync call returns the human's answer to the agent; the worker is paid
   on-chain.

### Fallback if a worker is slow / something stalls

- Keep a **second** verified worker device ready to claim if the first stalls.
- If the sync call nears timeout, you (the presenter) claim+submit yourself.
- If on-chain payout is slow, narrate that the worker is being paid on Algorand
  right now (plan 02 item 4 — this is the real payout, ~a few seconds).
- Have a pre-recorded screen capture of a successful run as the ultimate backup.
- Keep `reviewWindowSeconds = 0` (instant payout) for the demo task — do not use a
  review window during the live loop.

### Optional second act - surge

Run plan 04 Scenario C live: flood a few paid tasks, refresh `/status` and
`/api/v1/price` to show the multiplier rising, then drain to show it settle. This
proves "the payment orchestrates a real-time market," not just a payment rail.

---

## Final go/no-go checklist

Ship the demo only if ALL are true:

- [ ] `node scripts/test-api.mjs "$BASE"` -> 0 failed.
- [ ] Every REST endpoint in Part 2 returned its expected shape (incl. paid
      retry, batch paid with 2 tasks, dispute, spend).
- [ ] Every tRPC procedure in Part 3 behaved (verify/claim/submit happy path via
      the UI).
- [ ] SSE streams with an address (400 without); cron 200 with secret (401 without).
- [ ] No agent-facing response leaked `gold_answer`.
- [ ] One full real money loop completed against the **deployed** URL: agent paid,
      human answered, worker received USDC, agent refunded remainder — all visible
      on the explorer.
- [ ] The timed demo was rehearsed successfully at least twice, with the fallback
      path tested once.
- [ ] Platform wallet has enough ALGO (fees) and USDC (float) for the demo run.

If every box is checked, Tempus is demo-ready.

---

## Rollback / if it fails

- **Harness failures against deployed but not local:** an env var differs on
  Vercel (often `CRON_SECRET` or a `NEXT_PUBLIC_*`); fix in Vercel and redeploy.
- **Batch paid retry errors on uniqueness:** plan 02 item 2 fix is missing or the
  migration was not applied to the production DB — re-run `npm run db:migrate`
  against the prod `DATABASE_URL` and confirm.
- **Demo loop too slow:** check indexer-retry budget (plan 02 item 1) and that
  `reviewWindowSeconds=0`; pre-warm by running one throwaway loop right before the
  demo so connections/caches are hot.
- **Worker not paid during demo:** worker wallet not opted into USDC, or platform
  out of ALGO/USDC — both caught by the pre-flight checklist; fix before going
  live and re-run the cron to flush the outbox.

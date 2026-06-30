# 04 - End-to-End Testnet Validation (real on-chain money loop)

> Goal: prove the full Tempus money loop works with **real USDC on Algorand
> testnet**, end to end, plus the key product scenarios (surge, gold, consensus,
> dispute refund, expiry auto-refund). This is where "it compiles" becomes "it
> actually pays a human and refunds the agent."

**Prerequisites:** Plans [00](00-overview.md)-[03](03-code-verification-and-tests.md)
complete. Wallets opted-in and funded (plan 01). Audit fixes merged (plan 02).
Unit tests + build green (plan 03).

**Files to read first:**
- `DEMO.md` (the human-readable demo steps)
- `src/app/api/v1/task/route.ts`, `src/app/api/v1/task/sync/route.ts`
- `src/server/services/taskService.ts` (`verifyPayment`, `finalizeSubmission`)
- `src/app/api/cron/cleanup/route.ts`

**Tools you need:**
- The dev server running: `npm run dev`
- `curl` + `jq`
- A block explorer: https://testnet.explorer.perawallet.app/ (or Lora:
  https://lora.algokit.io/testnet)
- The agent wallet mnemonic (to sign payments) and the worker wallet in Pera
- Optionally: the SDK in `packages/sdk-ts` and `src/agent/client.ts` to script the
  agent side

---

## How payment works (so you can pay manually or by script)

The agent must send a **USDC asset-transfer** to the platform address with the
**transaction note set to the `taskId`** (or `batchId` for batches), for the exact
`escrowAmount` from the 402. Helper script to pay (save as `pay.mjs`, do not
commit; reads `AGENT_MNEMONIC` from env):

```js
// pay.mjs <platformAddress> <amountUSDC> <note>
import algosdk from "algosdk";
const [, , to, amountStr, note] = process.argv;
const USDC_TESTNET = 10458941;
const algod = new algosdk.Algodv2("", "https://testnet-api.algonode.cloud", "");
const acct = algosdk.mnemonicToSecretKey(process.env.AGENT_MNEMONIC);
const sp = await algod.getTransactionParams().do();
const txn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
  sender: acct.addr,
  receiver: to,
  amount: Math.round(Number(amountStr) * 1e6),
  assetIndex: USDC_TESTNET,
  suggestedParams: sp,
  note: new Uint8Array(Buffer.from(note)),
});
const signed = txn.signTxn(acct.sk);
const { txid } = await algod.sendRawTransaction(signed).do();
await algosdk.waitForConfirmation(algod, txid, 4);
console.log(txid);
```

Run: `AGENT_MNEMONIC="..." node pay.mjs <platformAddress> <escrowAmount> <taskId>`

---

## Scenario A - Happy path single task (the core loop) — DO THIS FIRST

```mermaid
sequenceDiagram
  participant A as Agent
  participant T as Tempus
  participant C as Algorand
  participant W as Worker (Pera)
  A->>T: POST /api/v1/task (Idempotency-Key)
  T-->>A: 402 {taskId, escrowAmount, platformAddress, note}
  A->>C: USDC transfer (note=taskId)
  A->>T: POST /api/v1/task (x-task-id, x-payment-tx-id)
  T->>C: verifyPayment (indexer, with retry)
  T-->>A: 200 {status: paid}
  W->>T: claim + submit (dashboard)
  T->>C: sendPayout USDC -> worker
  T->>C: refund unused escrow -> agent
  T-->>A: webhook / GET result {answer, payoutTxId, refundTxId}
```

### Steps

1. **Create** (expect 402):

```bash
curl -s -X POST http://localhost:3000/api/v1/task \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: e2e-$(date +%s)" \
  -d '{"description":"Is this a stop sign? (e2e)","taskType":"image_label","maxMinutes":1,"payerAddress":"<AGENT_ADDRESS>","payload":{"imageUrl":"https://upload.wikimedia.org/wikipedia/commons/f/f9/STOP_sign.jpg","options":["yes","no","unclear"]}}' | tee /tmp/create.json | jq
```

Capture `taskId`, `escrowAmount`, `platformAddress`:

```bash
TASK_ID=$(jq -r .taskId /tmp/create.json)
ESCROW=$(jq -r .escrowAmount /tmp/create.json)
PLATFORM=$(jq -r .platformAddress /tmp/create.json)
```

2. **Pay** on-chain (note == taskId, exact escrow):

```bash
TXID=$(AGENT_MNEMONIC="..." node pay.mjs "$PLATFORM" "$ESCROW" "$TASK_ID")
echo "paid tx: $TXID"
```

Confirm the transfer on the explorer (correct receiver, asset 10458941, amount,
note decodes to the taskId).

3. **Verify** (retry the POST with payment headers; expect 200 `paid`):

```bash
curl -s -X POST http://localhost:3000/api/v1/task \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: e2e-verify-$(date +%s)" \
  -H "x-task-id: $TASK_ID" \
  -H "x-payment-tx-id: $TXID" \
  -d '{"description":"Is this a stop sign? (e2e)"}' | jq
```

Expected: `{ "status": "paid", "taskId": "..." }`. (If this fails with "payment
verification failed" but the explorer shows the transfer, the indexer-lag fix
from plan 02 item 1 is missing or the platform wallet is not opted in — see
rollback.)

4. **Claim + submit** as the worker:
   - On a phone/second browser, open `http://<your-LAN-ip>:3000/dashboard` (or the
     deployed URL in plan 06).
   - Connect Pera Wallet (TestNet), verify the signature (the "Pera verified"
     badge appears).
   - The task appears in the live queue (SSE). Claim it, choose an answer, submit.

5. **Confirm payout + refund** on-chain and via API:

```bash
curl -s "http://localhost:3000/api/v1/task?taskId=$TASK_ID" | jq
```

Expected JSON: `task.status` is `completed`, `final_amount` > 0,
`refund_amount` >= 0, `refunded` true if there was leftover escrow. There should
be NO `gold_answer` field (plan 02 item 5).

On the explorer:
- A USDC transfer from platform -> **worker** (the payout).
- A USDC transfer from platform -> **agent** (the refund of unused escrow), if any.

### Expected DB state (query Neon)

```sql
SELECT status, final_amount, billed_minutes, refund_amount, payment_tx_id
FROM tasks WHERE id = '<TASK_ID>';
SELECT kind, status, amount, tx_id, attempts FROM payout_outbox WHERE task_id = '<TASK_ID>';
SELECT from_status, to_status FROM task_events WHERE task_id = '<TASK_ID>' ORDER BY created_at;
```

Expected:
- `tasks.status = completed`, `payment_tx_id = <TXID>`.
- `payout_outbox`: a `payout` row `confirmed` with a `tx_id`; a `refund` row
  `confirmed` if refund > 0.
- `task_events`: `pending_payment -> paid -> claimed -> completing -> completed`.

**Done when:** the worker wallet received USDC, the agent received the refund (if
any), and DB + explorer agree. **This single scenario is the minimum bar for the
global definition of done.**

---

## Scenario B - Sync endpoint (blocking agent call)

Same as A but using `POST /api/v1/task/sync`, which long-polls until terminal.

1. Create via sync (expect 402), pay, then retry sync with headers and a
   `timeoutSeconds`:

```bash
curl -s -X POST http://localhost:3000/api/v1/task/sync \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: sync-$(date +%s)" \
  -H "x-task-id: $TASK_ID" \
  -H "x-payment-tx-id: $TXID" \
  -d '{"description":"...","timeoutSeconds":120}' | jq
```

2. While it is waiting, claim+submit on the dashboard.

Expected: the HTTP call returns `{ status: "completed", task: {...}, synced: true }`
once the worker submits (within the timeout). On timeout it returns 408.

**Done when:** the sync call blocks and then resolves with the worker's answer.

---

## Scenario C - Surge pricing (proves the "market")

1. Read the baseline:

```bash
curl -s http://localhost:3000/api/v1/price | jq '{surgeMultiplier, paidQueueDepth, effectiveRateUsdcPerMin}'
```

2. Flood the queue with paid-but-unclaimed tasks. The simplest way to raise
   `paidQueueDepth` is to actually pay several tasks (surge counts `status='paid'`
   non-gold tasks). For a quick demo you can create+pay ~5-10 small tasks (loop
   Scenario A steps 1-3 without claiming). Thresholds (from `pricing.ts`):
   depth >= 2 -> 1.5x, >= 5 -> 2x, >= 10 -> 3x, >= 20 -> 5x; plus pickup-latency
   and depth/worker-ratio bumps.

3. Re-read the price and watch the multiplier rise:

```bash
curl -s http://localhost:3000/api/v1/price | jq '.surgeMultiplier'
```

4. Have workers claim the backlog, then watch it settle back toward 1x.

**Done when:** `surgeMultiplier` visibly increases with depth and falls as the
queue drains. (Note: surge is locked into each task at creation time, so already-
created tasks keep their quoted price.)

**Demo shortcut:** you can demonstrate surge without paying by noting that depth
counts only `paid` tasks; for a no-funds visual, temporarily show the formula and
`/status` page. For the real proof, use paid tasks.

---

## Scenario D - Gold spot-check (worker accuracy, no agent billing)

Gold tasks are injected ~1 in 10 into a worker's queue and are never linked to an
agent payer. Read `src/server/domain/goldTasks.ts` and
`src/server/services/queueService.ts` for injection logic.

1. Ensure gold tasks are seeded (they are inserted with `is_gold = true`; confirm
   `SELECT count(*) FROM tasks WHERE is_gold = true;` > 0, otherwise run the seed
   path referenced in `goldTasks.ts`).
2. As a worker, claim tasks repeatedly until a gold one is served (roughly 1 in
   10). Submit a correct answer, then (with a different test worker) submit a wrong
   one.
3. Check the worker's accuracy update:

```sql
SELECT address, accuracy_score, gold_correct, gold_total, probation
FROM workers WHERE address = '<WORKER_ADDRESS>';
```

Expected: `gold_total` increments; `accuracy_score` moves per the Bayesian prior;
a worker that drops below `MIN_ACCURACY_THRESHOLD` (0.5) gets `probation = true`
and can only see gold tasks until restored.

**Done when:** gold submission updates accuracy and **no** payout/refund occurs for
the gold task (it has no agent money).

---

## Scenario E - Consensus (2-3 workers, majority)

1. Create a task with `consensusRequired: 2` (escrow = per-worker x 2):

```bash
curl -s -X POST http://localhost:3000/api/v1/task \
  -H "Content-Type: application/json" -H "Idempotency-Key: cons-$(date +%s)" \
  -d '{"description":"Consensus: is the light red?","taskType":"verify_photo","maxMinutes":1,"consensusRequired":2,"payerAddress":"<AGENT_ADDRESS>"}' | jq
```

2. Pay the full escrow (note == taskId), verify.
3. Have **two** different verified workers each claim and submit.
4. Inspect the result:

```bash
curl -s "http://localhost:3000/api/v1/task?taskId=$TASK_ID" | jq '{status, consensus, consensusAnswer, submissions}'
```

Expected: if both agree -> `status: completed`, `consensus: true`,
`consensusAnswer` set, and **each** worker is paid (two payout rows in
`payout_outbox`). If they split (e.g. 1 vs 1) -> `status: disputed`,
`consensus: false`, all submissions returned to the agent.

**Done when:** both workers are paid and majority/dispute resolves correctly.

---

## Scenario F - Dispute window refund (opt-in hold)

1. Create a task with `reviewWindowSeconds: 120` and a `payerAddress`.
2. Pay + verify, claim + submit. The task goes to `pending_review` and the payout
   is **scheduled** (not yet sent) in the outbox.
3. Within the window, the agent disputes:

```bash
curl -s -X POST "http://localhost:3000/api/v1/task/$TASK_ID/dispute" \
  -H "Content-Type: application/json" \
  -d '{"reason":"answer looks wrong"}' | jq
```

Expected: `status: disputed`, the scheduled worker payout is cancelled
(`payout_outbox` payout row -> `failed` with `cancelled_by_dispute`), the worker
is penalized (`penalizeWorkerOnDispute`), and a **refund** to the agent is
sent/queued.

4. Confirm on-chain the agent got refunded and the worker did **not** get paid.

**Done when:** dispute cancels the payout, refunds the agent, and penalizes the
worker.

> Also verify the inverse: with `reviewWindowSeconds: 120` and **no** dispute,
> after the window passes the cron/outbox sends the payout (Scenario G covers cron).

---

## Scenario G - Expiry auto-refund + cron / outbox

1. Create a task with a `payerAddress`, pay it (status `paid`), but **do not
   claim** it. It expires 10 minutes after creation (`expires_at`).
2. Trigger the cron manually (it also runs every minute on Vercel):

```bash
curl -s http://localhost:3000/api/cron/cleanup \
  -H "Authorization: Bearer $(grep '^CRON_SECRET=' .env.local | cut -d= -f2- | tr -d '\"')" | jq
```

Expected response: `{ releasedClaims, expiredTasks, refundsQueued, outbox: {...} }`.

3. After the cron, confirm the expired paid task was refunded to the agent:

```bash
curl -s "http://localhost:3000/api/v1/task?taskId=$TASK_ID" | jq '{status, refund_amount}'
```

Expected: `status: refunded` (or `expired` then `refunded` once the outbox sends),
and an on-chain USDC refund from platform -> agent.

Also use the cron to drain any payouts that failed earlier (e.g. a worker who was
not opted into USDC at submit time but opted in afterward): the outbox retries on
each cron run, up to 5 attempts, then writes to `dead_letters`.

**Done when:** an unclaimed paid task auto-refunds the agent via cron, and the
outbox retry path is observed.

---

## Scenario H - Agent spend analytics + status page

1. After running scenarios above, check agent spend:

```bash
curl -s "http://localhost:3000/api/v1/account/<AGENT_ADDRESS>/spend?days=1" | jq
```

Expected: spend totals broken down (by task type / over time) for that payer.

2. Open `http://localhost:3000/status` and confirm it shows queue depth, surge
   multiplier, pickup latency, completed-today, and any dead letters.

**Done when:** spend reflects the test tasks and `/status` shows live metrics.

---

## Master verification checklist

- [ ] A: real end-to-end loop — worker paid, agent refunded, DB + explorer agree.
- [ ] B: sync endpoint blocks then returns the answer.
- [ ] C: surge multiplier rises with depth and settles as it drains.
- [ ] D: gold submission updates accuracy; no agent money moves.
- [ ] E: consensus pays all workers and resolves majority/dispute.
- [ ] F: dispute cancels payout, refunds agent, penalizes worker.
- [ ] G: expiry auto-refunds via cron; outbox retries work.
- [ ] H: spend analytics + `/status` reflect activity.
- [ ] No agent-facing response ever contained `gold_answer`.

> Clean up the throwaway `pay.mjs` / `optin.mjs` scripts and any mnemonics from
> your shell history before moving on.

---

## Rollback / if it fails

- **Verify returns "payment verification failed" but explorer shows the transfer:**
  (a) indexer lag — confirm plan 02 item 1 retry is in place; (b) platform wallet
  not opted into USDC; (c) wrong amount (must equal `escrowAmount` exactly);
  (d) note not equal to taskId. Re-check each.
- **Worker never gets paid:** worker wallet not opted into USDC -> payout failed
  into outbox. Opt in, then run the cron to retry. Check `payout_outbox.last_error`
  and `dead_letters`.
- **Refund never arrives:** the task had no `payerAddress` (refunds need it), or
  refund amount was 0. Always pass `payerAddress` in create for demos.
- **Submit is slow (several seconds):** expected — it waits for on-chain payout
  confirmation (plan 02 item 4). Not a bug.
- **Consensus task stuck:** ensure two *distinct* verified workers claimed; a
  single worker cannot fill multiple consensus slots (`UNIQUE(task_id, worker_address)`).

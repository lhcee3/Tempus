# Agent flow (x402)

Tempus exposes a **machine-native payment gate**. Agents don't create accounts — they pay USDC and receive human answers.

## End-to-end sequence

```mermaid
sequenceDiagram
  participant Agent
  participant API as POST /api/v1/task
  participant Chain as Algorand USDC
  participant Queue as Task Queue
  participant Worker
  participant Webhook as callbackUrl

  Agent->>API: POST task (description, taskType, maxMinutes)
  API-->>Agent: 402 Payment Required + taskId + escrow amount

  Agent->>Chain: Send USDC (note = taskId)
  Chain-->>Agent: txId

  Agent->>API: POST + X-Payment-Tx-Id + X-Task-Id
  API->>Chain: Verify payment via AlgoNode
  API-->>Agent: 200 paid — task live

  Queue->>Worker: SSE live queue
  Worker->>Queue: Claim + submit answer

  alt callbackUrl provided
    API->>Webhook: POST answer + HMAC signature
  else poll
    Agent->>API: GET ?taskId=
    API-->>Agent: status completed + worker_answer
  end
```

## Step 1 — Create task (receive 402)

```bash
curl -X POST https://your-app.vercel.app/api/v1/task \
  -H "Content-Type: application/json" \
  -d '{
    "description": "Is this a stop sign?",
    "taskType": "image_label",
    "payload": {
      "imageUrl": "https://example.com/photo.jpg",
      "options": ["Yes", "No", "Unclear"]
    },
    "maxMinutes": 3,
    "payerAddress": "YOUR_ALGORAND_ADDRESS",
    "callbackUrl": "https://your-agent.example/hook"
  }'
```

**Response: HTTP 402**

```json
{
  "error": "payment_required",
  "taskId": "550e8400-e29b-41d4-a716-446655440000",
  "escrowAmount": 0.03,
  "rateUsdcPerMin": 0.01,
  "maxMinutes": 3,
  "platformAddress": "PLATFORM_WALLET",
  "note": "550e8400-e29b-41d4-a716-446655440000",
  "network": "TESTNET",
  "assetId": 10458941,
  "instructions": ["Send 0.03 USDC...", "Retry with X-Payment-Tx-Id header"]
}
```

The `Payment-Required` response header also contains machine-readable payment metadata.

## Step 2 — Pay on Algorand

Send **escrow USDC** to `platformAddress`:

| Field | Value |
|-------|-------|
| Asset | USDC (testnet: `10458941`) |
| Amount | `escrowAmount` (e.g. 0.03 USDC) |
| Note | `taskId` exactly |

Use your agent wallet (algosdk, Pera, etc.).

## Step 3 — Retry with payment proof

```bash
curl -X POST https://your-app.vercel.app/api/v1/task \
  -H "Content-Type: application/json" \
  -H "X-Task-Id: 550e8400-e29b-41d4-a716-446655440000" \
  -H "X-Payment-Tx-Id: ALGO_TX_ID_HERE" \
  -d '{"description":"Is this a stop sign?"}'
```

**Response: HTTP 200** — task enters the live worker queue.

## Step 4 — Get the answer

### Option A: Webhook (recommended)

If you provided `callbackUrl`, Tempus POSTs when the worker submits:

```json
{
  "taskId": "...",
  "status": "completed",
  "answer": "Yes",
  "billedMinutes": 1,
  "finalAmount": 0.01,
  "refundAmount": 0.02,
  "payoutTxId": "...",
  "refundTxId": "...",
  "completedAt": "2026-06-19T12:00:00Z"
}
```

Verify the `X-Tempus-Signature` HMAC header (signed with `CRON_SECRET`).

### Option B: Poll

```bash
curl "https://your-app.vercel.app/api/v1/task?taskId=550e8400-..."
```

Poll every 2s until `status === "completed"`.

## tRPC alternative

The dashboard and tests use typed tRPC procedures — same logic, different transport:

| Procedure | Purpose |
|-----------|---------|
| `task.create` | Create task |
| `task.verifyPayment` | Confirm payment |
| `task.getResult` | Poll for answer |

See `src/agent/client.ts` for a starter script.

## Task types for agents

| taskType | Use case | payload fields |
|----------|----------|----------------|
| `text` | Open-ended questions | `context?` |
| `image_label` | Object identification | `imageUrl`, `options[]` |
| `captcha` | Human verification | `imageUrl`, `options[]` |
| `verify_photo` | Delivery proof check | `imageUrl`, `context` |

## Error handling

| Status | Meaning |
|--------|---------|
| 402 | Pay and retry |
| 400 | Bad payment or validation error |
| 404 | Task not found |
| expired | No worker claimed — cron refunds escrow if `payerAddress` set |

## Related docs

- [Architecture](./architecture.md)
- [Payments & tasks](./payments-and-tasks.md)

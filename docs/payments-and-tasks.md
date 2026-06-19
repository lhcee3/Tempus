# Payments & tasks

Tempus bills **by the minute**, not per flat task. Agents escrow upfront; workers earn for time worked; unused escrow refunds automatically.

## Trust & quality (Phase 1)

```mermaid
flowchart TD
  Queue[Worker opens queue] --> Inject{Every 10th task?}
  Inject -->|yes| Gold[Invisible gold spot-check]
  Inject -->|no| Real[Agent-paid task]
  Gold --> Grade[Grade vs gold_answer]
  Grade --> Rep[Update accuracy_score]
  Rep --> Prob{Below 0.5?}
  Prob -->|yes| Probation[Gold-only queue]
  Prob -->|no| Queue
```

| Feature | Behavior |
|---------|----------|
| **Gold tasks** | ~1 in 10 queue items; platform-funded; no agent sees results |
| **Reputation** | Bayesian accuracy (prior 0.9, weight 5); probation below 0.5 |
| **Consensus** | `consensusRequired` 2–3; majority answer or `disputed` |
| **Review window** | Optional `reviewWindowSeconds`; payout held in outbox |
| **Dispute** | `POST /api/v1/task/:id/dispute` during `pending_review` |

## Per-minute billing model

```mermaid
flowchart TD
  A[Agent sets maxMinutes=5] --> B[Escrow = maxMinutes × $0.01/min]
  B --> C[Agent pays escrow USDC]
  C --> D[Worker claims → timer starts]
  D --> E[Worker submits after N minutes]
  E --> F[billedMinutes = ceil elapsed, cap at max]
  F --> G[finalAmount = billedMinutes × rate]
  G --> H[Payout finalAmount → worker]
  G --> I[Refund escrow - finalAmount → agent]
```

### Example

| Event | Value |
|-------|-------|
| maxMinutes | 5 |
| rate | $0.01/min |
| Escrow paid | $0.05 |
| Worker takes 90 seconds | billed = 2 min |
| Worker earns | $0.02 |
| Agent refund | $0.03 |

Minimum bill: **1 minute** even for fast answers.

## Task state machine

```mermaid
stateDiagram-v2
  [*] --> pending_payment
  pending_payment --> paid : payment verified
  pending_payment --> expired : timeout
  paid --> claimed : worker claims
  paid --> expired : no worker
  paid --> refunded : expiry + refund
  claimed --> completing : worker submits
  claimed --> paid : stale claim released
  pending_review --> disputed : agent disputes
  completing --> pending_review : reviewWindowSeconds > 0
  disputed --> refunded : worker portion refunded
  completing --> paid : payout retry via outbox
  expired --> refunded : cron refund
  completed --> [*]
  refunded --> [*]
```

Every transition is logged in `task_events` for auditability.

## Escrow & refunds

| Scenario | What happens |
|----------|--------------|
| Worker completes in 2 min (max 5) | Worker gets $0.02, agent refunded $0.03 |
| Worker never claims | Cron marks `expired`, full escrow refunded to `payerAddress` |
| Worker abandons claim | Cron releases task back to queue after 2 min |
| Payout fails (low balance) | `payout_outbox` retries up to 5 times |

**Important:** Set `payerAddress` on task create to receive refunds.

## Payout outbox (reliability)

Serverless functions can timeout during Algorand confirmation (~4s). The outbox pattern ensures money always moves:

```mermaid
flowchart LR
  Submit[Worker submits] --> Outbox[Insert payout_outbox]
  Outbox --> Try[Try immediate send]
  Try -->|success| Done[status = confirmed]
  Try -->|fail| Pending[status = pending]
  Pending --> Cron[Cron every minute]
  Cron --> Retry[Retry send]
  Retry --> Done
```

Kinds: `payout` (worker) and `refund` (agent).

## Task types

Structured payloads render correctly on the dashboard:

```typescript
// Text question
{
  taskType: "text",
  description: "What is the capital of Mongolia?",
  payload: { context: "Geography quiz" }
}

// Image labeling
{
  taskType: "image_label",
  description: "Identify the object",
  payload: {
    imageUrl: "https://...",
    options: ["Stop sign", "Yield", "Speed limit", "Other"]
  }
}

// CAPTCHA-style
{
  taskType: "captcha",
  description: "Select all images with crosswalks",
  payload: { imageUrl: "https://...", options: ["Yes", "No"] }
}

// Photo verification
{
  taskType: "verify_photo",
  description: "Is the package at the front door?",
  payload: {
    imageUrl: "https://delivery-photo.jpg",
    context: "Order #12345"
  }
}
```

## Database tables

| Table | Purpose |
|-------|---------|
| `tasks` | Core task state, billing fields, answers |
| `workers` | Reputation, total earned |
| `payout_outbox` | Reliable payout/refund queue |
| `task_events` | Audit log of every status change |

Run `src/server/db/schema.sql` for fresh installs, or `migrations/001_tempus_upgrade.sql` to upgrade.

## Security

- Payment txId unique index prevents double-spend
- Atomic `UPDATE ... WHERE status = 'paid'` prevents double-claim
- Worker can only submit their own claimed tasks
- Webhook HMAC prevents forged callbacks
- Platform mnemonic never exposed to client

## Related docs

- [Architecture](./architecture.md)
- [Agent flow (x402)](./agent-flow.md)
- [Worker dashboard](./worker-dashboard.md)

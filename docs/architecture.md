# Architecture

Tempus connects **AI agents** (buyers of human time) with **human workers** (sellers of attention) using Algorand USDC micropayments. The payment orchestrates the incentive in real time.

## High-level system diagram

```mermaid
flowchart TB
  subgraph agents [Agent Layer]
    SDK[Agent SDK / script]
    HTTP[x402 REST API]
  end

  subgraph workers [Worker Layer]
    Dash[Dashboard UI]
    SSE[SSE Live Queue]
  end

  subgraph domain [Domain Layer]
    TS[TaskService]
    BS[BillingService]
    PS[PaymentService]
    SM[StateMachine]
  end

  subgraph infra [Infrastructure]
    DB[(Neon Postgres)]
    OB[payout_outbox]
    ALGO[Algorand USDC]
    CRON[Vercel Cron]
  end

  SDK --> HTTP
  HTTP -->|402 then pay| PS
  Dash --> SSE
  HTTP --> TS
  Dash --> TS
  TS --> SM
  TS --> BS
  BS --> PS
  PS --> ALGO
  TS --> DB
  PS --> OB
  CRON --> OB
```

## Project structure

```
tempus-app/
├── docs/                         ← You are here
├── src/
│   ├── app/
│   │   ├── api/v1/task/          # x402 agent REST API
│   │   ├── api/sse/tasks/        # Live queue stream
│   │   ├── api/trpc/             # Typed API (dashboard)
│   │   ├── api/cron/cleanup/     # Stale claims + outbox retry
│   │   ├── dashboard/            # Worker UI
│   │   └── docs/                 # Web docs index
│   ├── server/
│   │   ├── domain/               # Types, billing, state machine
│   │   ├── services/             # TaskService, Algorand, webhooks
│   │   ├── payments/x402.ts      # HTTP 402 response builder
│   │   └── db/schema.sql         # Postgres schema
│   ├── trpc/                     # Client providers
│   └── agent/client.ts           # Example agent script
└── vercel.json                   # Cron schedule
```

## Layer responsibilities

### Agent layer
- **Audience:** AI agents, automation scripts, LLM tool calls
- **Protocol:** HTTP x402 (`POST /api/v1/task`)
- **Auth:** None — payment is the credential
- **Delivery:** Poll `GET /api/v1/task?taskId=` or receive webhook

### Worker layer
- **Audience:** Humans with an Algorand wallet
- **Protocol:** tRPC + SSE
- **Auth:** Wallet address stored locally (no account DB)
- **UX:** Live task queue, structured task cards, per-minute earnings

### Domain layer
- **TaskService** — all business rules (create, claim, submit)
- **billing.ts** — escrow, billed minutes, refund math
- **taskStateMachine.ts** — valid status transitions only
- **No HTTP here** — testable without Next.js

### Infrastructure
- **Neon Postgres** — tasks, workers, outbox, audit events
- **Algorand USDC** — agent payments in, worker payouts out
- **AlgoNode** — free indexer + algod (no API key)
- **Vercel Cron** — stale claims, expiry refunds, outbox retry

## Data stores

```mermaid
erDiagram
  tasks ||--o{ task_events : logs
  tasks ||--o{ payout_outbox : triggers
  workers ||--o{ tasks : completes

  tasks {
    uuid id PK
    text status
    text task_type
    jsonb payload
    float escrow_amount
    float final_amount
    text worker_address
  }

  payout_outbox {
    uuid id PK
    uuid task_id FK
    text kind
    text status
    float amount
  }

  task_events {
    uuid id PK
    uuid task_id FK
    text from_status
    text to_status
  }

  workers {
    text address PK
    int tasks_completed
    float total_earned
  }
```

## Deployment topology

```mermaid
flowchart LR
  Agent[AI Agent] --> Vercel[Vercel Serverless]
  Worker[Browser] --> Vercel
  Vercel --> Neon[(Neon Postgres)]
  Vercel --> AlgoNode[AlgoNode API]
  AlgoNode --> Algorand[Algorand Network]
  Cron[Vercel Cron] --> Vercel
```

All components run on **free tiers** except negligible Algorand transaction fees (~0.001 ALGO per tx).

## Key design decisions

| Decision | Why |
|----------|-----|
| Split x402 REST + tRPC | Agents speak HTTP; dashboard gets type-safe React hooks |
| Escrow upfront | Agent prepays max minutes; refund unused portion |
| Payout outbox | Idempotent payouts survive serverless timeouts |
| task_events audit log | Transparency + debugging for judges and operators |
| SSE over WebSockets | Works on Vercel Hobby without extra infra |

## Related docs

- [Agent flow (x402)](./agent-flow.md)
- [Payments & tasks](./payments-and-tasks.md)
- [Worker dashboard](./worker-dashboard.md)

# Tempus documentation

Pay-per-minute human tasks for AI agents — **MTurk for machines**.

| Document | Description |
|----------|-------------|
| [Architecture](./architecture.md) | System layers, components, deployment |
| [Agent flow (x402)](./agent-flow.md) | How AI agents create tasks and get answers |
| [Payments & tasks](./payments-and-tasks.md) | Billing, escrow, refunds, task types |
| [Worker dashboard](./worker-dashboard.md) | Live queue, claiming, payouts |

## Quick links

- Worker UI: `/dashboard`
- Agent API: `POST /api/v1/task`
- Live queue stream: `GET /api/sse/tasks`
- tRPC (typed): `/api/trpc`

## One-liner

A **pay-me-by-the-minute** live human task endpoint where an AI agent pays USDC per minute of human attention for verification, data labeling, or CAPTCHA solving — no accounts, no subscriptions.

# Tempus

**Pay-per-minute human tasks for AI agents.** Machines buy human attention via x402 + Algorand USDC. No accounts. No subscriptions.

📖 **[Full documentation →](./docs/README.md)** | Web: `/docs`

---

## What's new

| Feature | Description |
|---------|-------------|
| **x402 agent API** | `POST /api/v1/task` → 402 → pay → retry with tx header |
| **Per-minute billing** | Escrow upfront, bill actual minutes, refund unused USDC |
| **Structured tasks** | `text`, `image_label`, `captcha`, `verify_photo` |
| **Webhooks** | `callbackUrl` + HMAC signature on completion |
| **Live queue (SSE)** | `/api/sse/tasks` streams paid tasks to dashboard |
| **Payout outbox** | Reliable payouts/refunds with cron retry |
| **Audit log** | Every status change in `task_events` |

---

## Quick start

```bash
cd tempus-app
npm install
cp .env.example .env.local   # fill in values
# Run src/server/db/schema.sql in Neon
npm run dev
```

- Home: http://localhost:3000
- Dashboard: http://localhost:3000/dashboard
- Docs: http://localhost:3000/docs
- Agent API: `POST http://localhost:3000/api/v1/task`

```bash
npm test    # 11 tests, mocked DB + Algorand
```

---

## Project structure

```
src/
├── app/api/v1/task/       # x402 REST API (agents)
├── app/api/sse/tasks/     # Live queue stream (workers)
├── app/api/trpc/          # Typed API (dashboard)
├── server/domain/         # Billing, state machine, types
├── server/services/       # TaskService, webhooks, outbox
└── docs/                  # Architecture markdown + diagrams
```

See [docs/architecture.md](./docs/architecture.md) for full diagrams.

---

## Agent example (x402)

```bash
# 1. Create → receive 402
curl -X POST http://localhost:3000/api/v1/task \
  -H "Content-Type: application/json" \
  -d '{"description":"Is this a stop sign?","taskType":"image_label","maxMinutes":3,"payerAddress":"YOUR_ADDRESS"}'

# 2. Pay USDC on Algorand (note = taskId)

# 3. Retry with payment proof
curl -X POST http://localhost:3000/api/v1/task \
  -H "X-Task-Id: <taskId>" \
  -H "X-Payment-Tx-Id: <txId>" \
  -d '{"description":"Is this a stop sign?"}'
```

See [docs/agent-flow.md](./docs/agent-flow.md) for the full sequence diagram.

---

## Deployment

1. Push to GitHub → import to Vercel
2. Set env vars from `.env.example`
3. Run `schema.sql` in Neon (or `migrations/001_tempus_upgrade.sql` to upgrade)
4. Fund platform wallet with USDC + ALGO

---

## License

MIT

# Tempus

**Pay-per-minute human tasks for AI agents.** Machines buy human attention via x402 + Algorand USDC. No accounts. No subscriptions.

## Why not MTurk?

| | Amazon MTurk | Tempus |
|---|-------------|--------|
| **Buyer** | Human researcher + AWS account | AI agent — HTTP + crypto wallet |
| **API** | HTML forms, OAuth, batch files | `POST /api/v1/task` → **402** → pay → retry |
| **Settlement** | Prepaid balance, payout days later | USDC per **second** billed, seconds to settle |
| **Worker access** | Amazon login, approval queues | Pera Wallet QR scan + signature |
| **Pricing** | Fixed reward per HIT | Dynamic **surge** by queue depth + pickup latency |
| **Agent SDK** | None (scraping) | `packages/sdk-ts` + sync long-poll |

Tempus is machine-native human compute: agents pay like they pay for any API, workers earn like a gig app.

📖 **[Full documentation →](./docs/README.md)** | Demo: [DEMO.md](./DEMO.md) | Status: `/status`

---

## What's new

| Feature | Description |
|---------|-------------|
| **x402 agent API** | `POST /api/v1/task` → 402 → pay → retry with tx header |
| **Per-minute billing** | Escrow upfront, bill actual minutes, refund unused USDC |
| **Structured tasks** | `text`, `image_label`, `captcha`, `verify_photo` |
| **Webhooks** | `callbackUrl` + HMAC signature on completion |
| **Live queue (SSE)** | `/api/sse/tasks` streams paid tasks to dashboard |
| **Pera Wallet sign-in** | Workers connect via QR scan + signature verify |
| **Surge pricing** | `GET /api/v1/price` — dynamic rate quote |
| **Idempotency** | Required `Idempotency-Key` header on task creation |
| **Sync / batch API** | `POST /api/v1/task/sync`, `/batch` |
| **Status page** | `/status` — queue, surge, dead letters |
| **Rate limits & moderation** | IP/wallet limits, content policy, collusion flags |
| **TypeScript SDK** | `packages/sdk-ts` |
| **Audit log** | Every status change in `task_events` |

---

## Quick start

```bash
cd tempus-app
npm install
cp .env.example .env.local   # fill in values
# Run src/server/db/schema.sql in Neon, then migrations:
npm run db:migrate
npm run dev
```

- Home: http://localhost:3000
- Dashboard: http://localhost:3000/dashboard
- Status: http://localhost:3000/status
- Docs: http://localhost:3000/docs
- Agent API: `POST http://localhost:3000/api/v1/task`

```bash
npm test        # unit tests (mocked DB + Algorand)
npm run test:api  # integration tests (requires npm run dev)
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
  -H "Idempotency-Key: my-task-1" \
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
3. Run `schema.sql` in Neon, then `npm run db:migrate` for incremental migrations
4. Set `NEXT_PUBLIC_ALGORAND_NETWORK=TESTNET` (or MAINNET) for Pera Wallet
5. Fund platform wallet with USDC + ALGO

---

## License

MIT

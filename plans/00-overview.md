# 00 - Overview & How to Use These Plans

> Read this file first. It explains what Tempus is, the current state of the
> repo, what is left to do, the order to do it in, and what "done" means.
> Every other plan in this folder is a self-contained runbook that assumes you
> have read this overview.

---

## What Tempus is

Tempus is a **pay-per-minute human task marketplace for AI agents**. An AI agent
pays a small amount of USDC (on Algorand) to put a task (e.g. "Is this a stop
sign?") into a live queue. A human worker with the dashboard open claims the
task, answers it, and is paid USDC instantly. The agent gets the answer back.

Tagline: "MTurk for machines" — no accounts, machine-native HTTP `402 Payment
Required` flow, sub-minute settlement.

### The three actors (memorize these — every plan uses them)

- **Agent** = the AI / script / buyer. Has its own Algorand wallet. **Pays** USDC.
- **Worker** = the human. Has their own Algorand wallet (connected via Pera).
  **Gets paid** USDC.
- **Platform wallet** = the "house" account controlled by Tempus (its mnemonic is
  in `.env.local` as `PLATFORM_MNEMONIC`). It **receives** the agent's escrow and
  **sends** payouts to workers and refunds to agents.

### Glossary

- **Escrow** — the USDC the agent pays up front when creating a task. Calculated
  as `maxMinutes x rate x surgeMultiplier x consensusRequired`. Held by the
  platform wallet until the task completes.
- **Payout** — USDC sent from the platform wallet to the worker for the actual
  billed time.
- **Refund** — unused escrow sent from the platform wallet back to the agent
  (`payerAddress`).
- **Outbox** — the `payout_outbox` table + cron worker that reliably sends
  payouts/refunds and retries failures (so money is never lost if a send fails).
- **x402** — the agent API pattern: `POST` a task, receive HTTP `402` with payment
  instructions, pay on-chain, retry the `POST` with the transaction id in a
  header.
- **Gold task** — a hidden spot-check with a known answer, injected ~1 in 10 to
  measure worker accuracy. Never billed to an agent.
- **Consensus task** — a task routed to 2-3 workers; the majority answer wins.
- **Surge** — dynamic price multiplier (1x-5x) based on queue depth, pickup
  latency, and worker supply.

---

## The money loop (what all of this exists to make work)

```mermaid
flowchart LR
  Agent["AI agent wallet"] -->|"1. POST /api/v1/task"| API["Tempus API"]
  API -->|"2. HTTP 402 + note=taskId"| Agent
  Agent -->|"3. USDC escrow on testnet"| Platform["Platform wallet"]
  Agent -->|"4. retry w/ x-payment-tx-id"| API
  API -->|"5. verifyPayment via indexer"| Indexer["AlgoNode indexer"]
  API -->|"6. task paid -> live queue"| Worker["Human worker (Pera)"]
  Worker -->|"7. claim + submit"| API
  API -->|"8. USDC payout"| Worker
  API -->|"9. refund unused escrow"| Agent
```

---

## Current state of the repo (snapshot)

The codebase already contains a full implementation of Phases 1-7 (trust/quality,
payment hardening, agent API, worker UX, abuse/security, observability, demo
polish). **The code exists but is largely uncommitted and has not been verified
end-to-end against the real Algorand testnet.** Do not re-build features that are
already present — your job is to verify, harden the blockchain path, validate
on-chain, deploy, and prove every endpoint live.

### Where things live

- **Agent REST API** (machine-facing): `src/app/api/v1/*`
  - `task/route.ts` (x402 create + verify), `task/sync/route.ts`,
    `task/batch/route.ts`, `task/[id]/dispute/route.ts`, `price/route.ts`,
    `account/[payerAddress]/spend/route.ts`
- **Live worker queue (SSE)**: `src/app/api/sse/tasks/route.ts`
- **Cron**: `src/app/api/cron/cleanup/route.ts` (+ `vercel.json` schedule)
- **tRPC API** (dashboard-facing): `src/server/api/routers/*`
  (`task.ts`, `worker.ts`, `health.ts`), mounted at `src/app/api/trpc/[trpc]/route.ts`
- **Shared business logic**: `src/server/services/taskService.ts` (the core
  orchestrator), plus `pricing.ts`, `payoutOutbox.ts`, `metrics.ts`,
  `walletAuth.ts`, `moderation.ts`, `collusion.ts`, `rateLimit.ts`,
  `webhook.ts`, `queueService.ts`, `workerReputation.ts`
- **Blockchain wiring**: `src/server/services/algorand.ts`
  (`verifyPayment`, `sendPayout`, `getUsdcAssetId`, `getPlatformAccount`)
- **Domain**: `src/server/domain/*` (`billing.ts`, `consensus.ts`,
  `taskStateMachine.ts`, `answerSchemas.ts`, `goldTasks.ts`, `types.ts`)
- **DB**: `src/server/db/schema.sql` + `src/server/db/migrations/001..004`
- **Env validation**: `src/server/env.ts`
- **Tests**: `src/__tests__/*` (Vitest, mocked DB + Algorand), and a live
  HTTP harness at `scripts/test-api.mjs`
- **SDK**: `packages/sdk-ts`
- **Docs**: `docs/*`, `DEMO.md`, `README.md`

### Task status state machine (used throughout)

```mermaid
stateDiagram-v2
  [*] --> pending_payment
  pending_payment --> paid: verifyPayment ok
  pending_payment --> expired: no payment before expiresAt
  paid --> claimed: worker claims
  paid --> expired: no claim before expiresAt (refund to agent)
  claimed --> completing: submit (reviewWindow=0)
  claimed --> pending_review: submit (reviewWindow>0)
  completing --> completed: payout confirmed
  pending_review --> completed: review window passes, payout sent
  pending_review --> disputed: agent disputes (refund agent, penalize worker)
  claimed --> disputed: consensus split
  completed --> [*]
  refunded --> [*]
  expired --> [*]
  disputed --> [*]
```

---

## Scope of these plans

**In scope (demo-ready on Algorand TESTNET):**

- Verify the database is fully migrated.
- Verify and complete environment + on-chain prerequisites (wallets, USDC opt-in,
  funding).
- A focused **blockchain-correctness audit** with minimal fixes + tests.
- Code verification (typecheck, lint, unit tests, build).
- A real **end-to-end on-chain validation** of the money loop and key scenarios.
- **Deploy to Vercel** (testnet).
- A **final live endpoint-by-endpoint verification** + timed demo rehearsal.

**Out of scope (do NOT do these unless explicitly asked later):**

- Mainnet cutover.
- New stretch features (Python SDK, public task explorer, real ML moderation,
  CI/GitHub Actions, npm publish of the SDK).
- Re-architecting or re-spec'ing already-built Phase 1-7 features.

---

## Execution order

Do the plans in this exact order. Do not skip ahead — later plans assume earlier
ones passed.

1. **[01-environment-and-blockchain-setup.md](01-environment-and-blockchain-setup.md)**
   — get the DB, env, wallets, opt-ins, and funding correct.
2. **[02-blockchain-architecture-audit.md](02-blockchain-architecture-audit.md)**
   — make the on-chain path airtight (fixes + tests).
3. **[03-code-verification-and-tests.md](03-code-verification-and-tests.md)**
   — typecheck, lint, unit tests, build all green.
4. **[04-end-to-end-testnet-validation.md](04-end-to-end-testnet-validation.md)**
   — prove the real money loop and scenarios on testnet.
5. **[05-deploy-to-vercel.md](05-deploy-to-vercel.md)**
   — commit + deploy + smoke test the live URL.
6. **[06-final-endpoint-verification-and-demo.md](06-final-endpoint-verification-and-demo.md)**
   — hit every endpoint live + rehearse the demo + go/no-go.

> Important gate: **do not deploy (plan 05) before the audit (02) and the local
> end-to-end validation (04) pass.** Deploying broken on-chain logic wastes
> testnet funds and demo time.

---

## Global definition of done

The project is demo-ready when ALL of the following are true:

- [ ] All 4 migrations are applied to Neon and the `tasks.status` CHECK constraint
      includes `completing`, `pending_review`, and `disputed` (plan 01).
- [ ] `.env.local` has a real `DATABASE_URL`, a matching
      `PLATFORM_MNEMONIC`/`PLATFORM_ADDRESS`, and `ALGORAND_NETWORK=TESTNET`
      (plan 01).
- [ ] Platform wallet is opted into USDC and funded with ALGO + USDC; at least one
      worker wallet is opted into USDC; the agent wallet holds testnet USDC + ALGO
      (plan 01).
- [ ] Every blockchain audit item in plan 02 is either fixed or explicitly
      verified as safe, with a test.
- [ ] `npx tsc --noEmit`, `npm run lint`, `npm test`, and `npm run build` all pass
      (plan 03).
- [ ] At least one **real** testnet money loop completed: agent paid escrow ->
      worker paid out -> agent refunded the remainder, all visible on a block
      explorer (plan 04).
- [ ] The app is deployed to Vercel with all env vars and a fresh production
      `CRON_SECRET`; the cron runs (plan 05).
- [ ] Every endpoint (REST + tRPC + SSE + cron) returns the expected response
      against the deployed URL, verified with `scripts/test-api.mjs` and manual
      checks (plan 06).
- [ ] The timed demo has been rehearsed successfully with a fallback path (plan 06).

---

## Conventions for the implementing agent

- Work from the repo root: `/Volumes/Zeto/tempus/tempus-app` (adjust if the path
  differs on your machine).
- **Never commit `.env.local`** or any mnemonic/secret.
- Use **TESTNET** everywhere (`ALGORAND_NETWORK=TESTNET`,
  `NEXT_PUBLIC_ALGORAND_NETWORK=TESTNET`, USDC ASA `10458941`).
- Prefer small, surgical changes. The architecture is fine; only change code where
  an audit item in plan 02 proves a real bug.
- After each plan, update its checkboxes and only then move on.
- If a step fails, follow that plan's "Rollback / if it fails" section before
  continuing.

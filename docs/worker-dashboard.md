# Worker dashboard

The dashboard at `/dashboard` is where humans earn USDC by completing agent-paid tasks in real time.

## Worker flow

```mermaid
sequenceDiagram
  participant W as Worker (Pera app)
  participant Dash as /dashboard
  participant API as tRPC worker.* / task.*
  participant SSE as /api/sse/tasks
  participant Chain as Algorand

  W->>Dash: Connect Pera Wallet (scan QR on desktop)
  Dash->>W: Sign ownership message in Pera
  Dash->>API: worker.verify (signature check)
  Dash->>SSE: Open EventSource (live queue)
  SSE-->>Dash: Stream paid tasks every 2s

  W->>Dash: Click Claim
  Dash->>API: task.claim
  Note over Dash: Timer starts (billing)

  W->>Dash: Submit answer
  Dash->>API: task.submit
  API->>Chain: USDC payout
  Chain-->>W: Payment in wallet
  Dash-->>W: Success + txId
```

## Setup (one time)

### Recommended: Pera Wallet

1. Install [Pera Wallet](https://perawallet.app/) on your phone
2. Open `/dashboard` on desktop or mobile
3. Click **Connect Pera Wallet**
   - On desktop: scan the QR code with the Pera app
   - On mobile: Pera opens directly
4. Approve the **ownership signature** — proves you control the payout address
5. You are signed in; address is saved in `localStorage`

The app uses `NEXT_PUBLIC_ALGORAND_NETWORK` (`TESTNET` or `MAINNET`) — your Pera wallet must be on the same network.

### Fallback: manual address

Paste your **58-character Algorand address** without signing. You can claim tasks, but the dashboard shows you as unverified (no Pera badge).

Fund your wallet on the same network as the app (`TESTNET` or `MAINNET`).

## Pera Wallet sign-in details

| Step | What happens |
|------|----------------|
| Connect | `@perawallet/connect` opens modal / QR |
| Sign | Message: `Tempus worker login` + address + timestamp |
| Verify | Server checks Ed25519 signature via `worker.verify` |
| Session | Address + verified flag stored locally |

Signatures expire after **5 minutes** — reconnect if verification fails.

## Live queue (SSE)

The dashboard prefers **Server-Sent Events** over polling:

| Mode | Indicator | Behavior |
|------|-----------|----------|
| Live | `● Live (SSE)` | Updates every ~2s via `/api/sse/tasks` |
| Fallback | `○ Polling every 3s` | Uses tRPC if SSE disconnects |

```mermaid
flowchart LR
  SSE[/api/sse/tasks] -->|event stream| Dashboard
  Dashboard -->|fallback| tRPC[task.getPaid]
```

## Task cards by type

Each task shows type, description, rate, and max earnings:

| Type | UI |
|------|-----|
| `text` | Description + textarea |
| `image_label` | Image + option buttons |
| `captcha` | Image + Yes/No buttons |
| `verify_photo` | Image + context + options or text |

**Earnings display:** `up to $X.XX USDC` (escrow) and `$0.01/min · max N min`.

## Claiming rules

- Only **paid, unclaimed** tasks appear in the queue
- Claim is **atomic** — first worker wins
- After claim, you have **2 minutes** to submit (configurable via cron)
- If you timeout, task returns to the queue for others

## Submitting & payment

On submit:

1. Platform calculates **billed minutes** since claim
2. You receive `billedMinutes × $0.01` USDC
3. Success message shows amount + transaction ID
4. Unused escrow refunds to the agent automatically

```mermaid
flowchart TD
  Claim[Claim task] --> Timer[Timer running]
  Timer --> Submit[Submit answer]
  Submit --> Bill[Bill N minutes]
  Bill --> Pay[USDC → your wallet]
```

## Worker reputation

The `workers` table tracks:

- `tasks_completed`
- `total_earned`
- `accuracy_score` (gold task spot checks)
- `signature_verified` (Pera Wallet ownership proof)

No password login — keyed by wallet address.

## Troubleshooting

| Issue | Fix |
|-------|-----|
| No tasks appearing | Wait for an agent to pay; check network matches |
| Claim fails | Someone else claimed first — refresh queue |
| Submit fails | Ensure you claimed the task; check 2-min timeout |
| No payout received | Platform wallet may be low on USDC/ALGO — contact operator |

## Related docs

- [Architecture](./architecture.md)
- [Payments & tasks](./payments-and-tasks.md)
- [Agent flow (x402)](./agent-flow.md)

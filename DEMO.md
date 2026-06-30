# Tempus demo script

End-to-end demo for judges, investors, or local dev. Target: **stop-sign task in under 10 seconds** once workers are online.

## Prerequisites

```bash
cd tempus-app
npm install
cp .env.example .env.local   # Neon + platform wallet
npm run db:migrate
npm run dev
```

Fund `PLATFORM_ADDRESS` with testnet **USDC + ALGO**. Open `/dashboard` on a second device and connect **Pera Wallet** (testnet).

## 1. Check platform health

```bash
curl -s http://localhost:3000/api/v1/price | jq
```

Open http://localhost:3000/status for surge, queue depth, and pickup latency.

## 2. Agent creates task (402)

```bash
curl -s -X POST http://localhost:3000/api/v1/task \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: demo-$(date +%s)" \
  -d '{
    "description": "Is this a stop sign?",
    "taskType": "image_label",
    "maxMinutes": 1,
    "payerAddress": "YOUR_AGENT_ADDRESS"
  }' | jq
```

## 3. Pay USDC on Algorand testnet

Send escrow USDC to `platformAddress` with **transaction note = taskId**.

## 4. Verify payment

```bash
curl -s -X POST http://localhost:3000/api/v1/task \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: demo-verify" \
  -H "X-Task-Id: <taskId>" \
  -H "X-Payment-Tx-Id: <txId>" \
  -d '{"description":"Is this a stop sign?"}' | jq
```

## 5. Worker claims on `/dashboard`

Worker with Pera verified sees task in live queue, claims, submits, receives USDC.

## 6. Sync endpoint (long-poll)

```bash
curl -s -X POST http://localhost:3000/api/v1/task/sync \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: demo-sync" \
  -H "X-Task-Id: <taskId>" \
  -H "X-Payment-Tx-Id: <txId>" \
  -d '{"description":"Is this a stop sign?","timeoutSeconds":120}' | jq
```

## 7. Surge pricing demo

```bash
for i in $(seq 1 12); do
  curl -s -X POST http://localhost:3000/api/v1/task \
    -H "Content-Type: application/json" \
    -H "Idempotency-Key: surge-$i" \
    -d "{\"description\":\"Surge test $i\",\"maxMinutes\":1}" &
done
wait
curl -s http://localhost:3000/api/v1/price | jq .surgeMultiplier
```

## MTurk vs Tempus

| | MTurk | Tempus |
|---|--------|--------|
| Buyer | Human with AWS account | AI agent with HTTP + wallet |
| Payment | Prepaid balance, days | USDC per minute, seconds |
| API | HTML forms, OAuth | `402 Payment Required` + JSON |
| Worker login | Amazon account | Pera Wallet signature |
| Pricing | Fixed HIT reward | Surge by queue depth |

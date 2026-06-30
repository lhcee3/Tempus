# 01 - Environment & Blockchain Setup

> Goal: get the database, environment variables, wallets, USDC opt-ins, and
> funding into a correct, verified state so the rest of the plans can run a real
> testnet money loop. This plan changes **no application code** — it is setup and
> verification only.

**Prerequisites:** Read [00-overview.md](00-overview.md). You need a Neon account,
the repo cloned, Node 20+, and access to the Pera Wallet mobile app (testnet).

**Files to read first:**
- `src/server/env.ts` (the exact env vars that are validated)
- `.env.example` (the template)
- `src/utils/constants.ts` (USDC asset ids, AlgoNode URLs)
- `src/server/db/schema.sql` and `src/server/db/migrations/001..004`
- `scripts/migrate.mjs` (how migrations are applied)

---

## Background: why on-chain setup is the #1 cause of demo failure

Tempus moves real USDC on Algorand. Two facts about Algorand cause almost all
setup failures:

1. **You must "opt in" to an asset before you can receive it.** A wallet cannot
   hold or receive USDC (ASA `10458941` on testnet) until it has sent a 0-amount
   opt-in transaction for that asset. This applies to the **platform wallet**
   (must receive agent escrow) and **every worker wallet** (must receive payout).
2. **Every transaction costs ALGO fees.** The platform wallet signs a payout/
   refund transaction for every completion, so it needs ALGO, not just USDC.

If you skip these, payments silently fail: the agent's payment never lands, or
`sendPayout` throws and the payout ends up retried into `dead_letters`.

---

## Step 1 - Confirm the database is fully migrated

The base `schema.sql` only defines the original status values. The newer statuses
(`completing`, `pending_review`, `disputed`) and tables (`task_claims`,
`idempotency_keys`, `dead_letters`, etc.) are added by migrations `001`-`004`.
All four must be applied.

1. Ensure `.env.local` has a real `DATABASE_URL` (see Step 2 first if it does not).
2. Apply all migrations (idempotent — safe to re-run):

```bash
cd /Volumes/Zeto/tempus/tempus-app
npm run db:migrate
```

3. In the Neon SQL editor, verify the expected tables exist:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN (
    'tasks', 'workers', 'payout_outbox', 'task_events',
    'task_claims', 'worker_queue_stats', 'idempotency_keys',
    'pickup_events', 'abuse_flags', 'dead_letters',
    'rate_limit_buckets', 'webhook_nonces'
  )
ORDER BY table_name;
```

4. Verify the `tasks.status` CHECK constraint includes the new statuses:

```sql
SELECT pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conname = 'tasks_status_check';
```

Expected: the definition contains `completing`, `pending_review`, and `disputed`.

5. Verify the unique index that protects against payment replay exists:

```sql
SELECT indexname FROM pg_indexes
WHERE tablename = 'tasks' AND indexname = 'idx_tasks_payment_tx_id';
```

**Done when:** all 12 tables are present, the status CHECK contains the new
statuses, and `idx_tasks_payment_tx_id` exists.

> Note for plan 02: that unique index is correct for single tasks but conflicts
> with the batch flow. Do not remove it here — plan 02 handles the batch fix.

---

## Step 2 - Audit `.env.local` against `src/server/env.ts`

`src/server/env.ts` validates these variables at startup and throws if any are
missing/invalid. Create `.env.local` (copy from `.env.example`) and fill real
values:

| Variable | Required value | How to get it |
|----------|----------------|---------------|
| `DATABASE_URL` | real Neon Postgres URL ending in `?sslmode=require` | Neon Console -> your project -> Connect |
| `PLATFORM_MNEMONIC` | 25-word mnemonic of the platform wallet | Step 3 |
| `PLATFORM_ADDRESS` | 58-char address that **matches** the mnemonic | Step 3 |
| `ALGORAND_NETWORK` | `TESTNET` | literal |
| `NEXT_PUBLIC_ALGORAND_NETWORK` | `TESTNET` | literal (used by Pera in the browser) |
| `CRON_SECRET` | any random string >= 8 chars (local) | `openssl rand -hex 32` |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` for local | literal |
| `ALGONODE_BASE_URL_TESTNET` | optional; default is fine | leave unset or `https://testnet-idx.algonode.cloud` |

Verify the mnemonic and address match (this is the most common mistake):

```bash
node -e "const a=require('algosdk'); const acct=a.mnemonicToSecretKey(process.env.PLATFORM_MNEMONIC); console.log('derived:', acct.addr.toString()); console.log('env    :', process.env.PLATFORM_ADDRESS);" \
  $(grep -E '^PLATFORM_' .env.local | sed 's/^/ /' >/dev/null; echo)
```

Simpler/robust check — run this Node snippet after loading `.env.local` values
into your shell, or temporarily paste the values:

```bash
node -e "const a=require('algosdk'); const m=process.argv[1]; const acct=a.mnemonicToSecretKey(m); console.log(acct.addr.toString());" "$(grep '^PLATFORM_MNEMONIC=' .env.local | cut -d= -f2- | tr -d '\"')"
```

**Done when:** the derived address printed equals `PLATFORM_ADDRESS` in
`.env.local`, and starting `npm run dev` does not throw an env validation error.

---

## Step 3 - Wallet matrix: create the three wallets

You need three distinct Algorand testnet wallets. Keep their roles separate.

| Wallet | Role | Where the key lives | Needs ALGO? | Needs USDC opt-in? | Needs USDC balance? |
|--------|------|---------------------|-------------|--------------------|---------------------|
| Platform | house account | `.env.local` mnemonic | Yes (fees) | Yes (receive escrow) | Yes (payout float) |
| Worker | the human | Pera Wallet (phone) | Yes (opt-in fee) | Yes (receive payout) | No (earns it) |
| Agent | the buyer | a script / Pera | Yes (fees) | Yes (already, to hold) | Yes (to pay escrow) |

### Generate the platform wallet (if you do not already have one)

```bash
node -e "const a=require('algosdk'); const acct=a.generateAccount(); console.log('PLATFORM_MNEMONIC=\"'+a.secretKeyToMnemonic(acct.sk)+'\"'); console.log('PLATFORM_ADDRESS='+acct.addr.toString());"
```

Paste both lines into `.env.local`. **Never commit this file.**

### Worker wallet

Use Pera Wallet on a phone, switched to **TestNet** (Pera: Settings -> Developer
Settings -> Node Settings -> TestNet). Copy its address for funding/opt-in.

### Agent wallet

Either a second Pera account or a throwaway generated account whose mnemonic you
keep locally for the test scripts in plan 04.

---

## Step 4 - Fund the wallets with ALGO

Use the Algorand testnet dispenser:

- Testnet ALGO dispenser: https://bank.testnet.algorand.network/
  (also available via Pera: Account -> "Add funds" -> TestNet dispenser)

Fund:
- Platform wallet: a few ALGO (you reported ~10 ALGO already — that is plenty).
- Worker wallet: at least ~0.5 ALGO (covers opt-in + min balance).
- Agent wallet: a few ALGO.

**Done when:** all three addresses show a positive ALGO balance on
https://testnet.explorer.perawallet.app/ (or Allo / Lora explorer).

---

## Step 5 - Opt every receiving wallet into USDC (ASA 10458941) — CRITICAL

Each wallet that will **receive** USDC must opt in once.

- **Platform** must opt in (it receives agent escrow).
- **Worker** must opt in (it receives payouts).
- **Agent** is opted in already if it holds USDC; if not, opt it in before
  funding it with USDC.

### Option A - Opt in via Pera (worker + agent on phone)

In Pera (TestNet): open the account -> "Manage Assets"/"+ Add new asset" ->
search asset id `10458941` (USDC) -> approve the opt-in transaction.

### Option B - Opt in via script (platform wallet, headless)

The platform wallet's key is a mnemonic, so opt it in programmatically. Save this
as a throwaway script (do not commit), run once, then delete:

```js
// optin.mjs - run: node optin.mjs  (loads PLATFORM_MNEMONIC from env)
import algosdk from "algosdk";

const USDC_TESTNET = 10458941;
const algod = new algosdk.Algodv2("", "https://testnet-api.algonode.cloud", "");
const acct = algosdk.mnemonicToSecretKey(process.env.PLATFORM_MNEMONIC);

const sp = await algod.getTransactionParams().do();
const txn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
  sender: acct.addr,
  receiver: acct.addr, // self-transfer of 0 = opt-in
  amount: 0,
  assetIndex: USDC_TESTNET,
  suggestedParams: sp,
});
const signed = txn.signTxn(acct.sk);
const { txid } = await algod.sendRawTransaction(signed).do();
await algosdk.waitForConfirmation(algod, txid, 4);
console.log("Platform opted into USDC:", txid);
```

Run it with the mnemonic in the environment:

```bash
PLATFORM_MNEMONIC="$(grep '^PLATFORM_MNEMONIC=' .env.local | cut -d= -f2- | tr -d '\"')" node optin.mjs
rm optin.mjs
```

**Done when:** the platform, worker, and agent addresses all list USDC
(asset `10458941`) in their holdings on the explorer.

---

## Step 6 - Fund the spending wallets with testnet USDC

The **platform** wallet needs a USDC float (so it can pay workers before any agent
money arrives during testing), and the **agent** wallet needs USDC to pay escrow.

Get testnet USDC from a faucet, sent to the platform and agent addresses:
- Circle testnet USDC faucet (select Algorand testnet), or
- Any Algorand testnet USDC faucet / ask in the hackathon channel, or
- If you control a wallet that already holds testnet USDC, send some over.

Suggested amounts for a demo: 2-5 USDC to the platform, 2-5 USDC to the agent.
(Each task escrow is ~0.01-0.25 USDC, so this lasts many runs.)

**Done when:** platform and agent addresses show a positive USDC balance on the
explorer.

---

## Step 7 - On-chain sanity check via the running app

1. Start the dev server:

```bash
npm run dev
```

2. Confirm env + network are wired correctly through the price endpoint:

```bash
curl -s http://localhost:3000/api/v1/price | jq
```

Expected: JSON with `baseRateUsdcPerMin`, `surgeMultiplier`,
`effectiveRateUsdcPerMin`, `paidQueueDepth`, `refundPolicy`,
`minimumBillableSeconds: 15`.

3. Confirm the 402 response reports the correct platform address and asset id:

```bash
curl -s -X POST http://localhost:3000/api/v1/task \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: sanity-$(date +%s)" \
  -d '{"description":"sanity check","taskType":"text","maxMinutes":1}' | jq
```

Expected: HTTP 402 body with:
- `platformAddress` == your `PLATFORM_ADDRESS`
- `usdcAssetId` == `10458941`
- `network` == `TESTNET`
- `note` == the returned `taskId`
- `escrowAmount` > 0, `expiresAt` present, `refundPolicy` present

**Done when:** both responses are correct and the platform address/asset match
your funded, opted-in wallet.

---

## Verification checklist

- [ ] `npm run db:migrate` ran cleanly; all 12 tables exist.
- [ ] `tasks_status_check` includes `completing`, `pending_review`, `disputed`.
- [ ] `idx_tasks_payment_tx_id` exists.
- [ ] `.env.local` validated by `src/server/env.ts` (dev server starts with no env error).
- [ ] Platform mnemonic derives exactly `PLATFORM_ADDRESS`.
- [ ] Platform, worker, agent wallets each hold ALGO.
- [ ] Platform, worker, agent wallets are opted into USDC `10458941`.
- [ ] Platform and agent wallets hold testnet USDC.
- [ ] `/api/v1/price` and a 402 from `/api/v1/task` return correct platform
      address + asset id.

---

## Rollback / if it fails

- **Env validation error on `npm run dev`:** read the thrown message — it lists
  exactly which variable failed. Most often `PLATFORM_ADDRESS` does not match the
  mnemonic (re-run Step 2's derive check) or `DATABASE_URL` is still the example.
- **`npm run db:migrate` errors:** it splits on `;` and runs each statement; an
  error usually means a partial earlier run. The migrations are written with
  `IF NOT EXISTS` / `DROP CONSTRAINT IF EXISTS`, so re-running is safe. If a
  specific statement is stuck, run the migration files manually in the Neon SQL
  editor in order `schema.sql -> 001 -> 002 -> 003 -> 004`.
- **Payment never verifies later (plan 04):** 90% of the time the platform wallet
  is not opted into USDC, or the agent sent to the wrong address. Re-check Step 5
  and the `platformAddress` from the 402.
- **Payout fails later / lands in `dead_letters`:** the worker wallet is not
  opted into USDC. Opt it in (Step 5, Option A) and re-run the cron
  (`/api/cron/cleanup`) to retry the outbox.

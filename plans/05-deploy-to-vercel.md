# 05 - Deploy to Vercel (testnet)

> Goal: commit the verified work and deploy Tempus to Vercel on Algorand testnet,
> with all environment variables, a fresh production cron secret, and the
> every-minute cron active. End with a smoke test of the live URL.

**Prerequisites:** Plans [00](00-overview.md)-[04](04-end-to-end-testnet-validation.md)
complete. Unit tests + build green; at least Scenario A (real money loop) passed
locally. Do NOT deploy before that.

**Files to read first:**
- `vercel.json` (cron schedule), `next.config.ts`
- `.env.example` (the full env var list)
- `src/server/env.ts` (which vars are required/validated)
- `README.md` "Deployment" section

---

## Step 1 - Pre-commit safety check

1. Confirm secrets are not tracked. `.env.local` must be git-ignored:

```bash
git check-ignore .env.local   # should print: .env.local
git status --porcelain | grep -i env   # should NOT list .env.local
```

2. Make sure no throwaway scripts with mnemonics remain (`pay.mjs`, `optin.mjs`)
   and no secrets are in any tracked file:

```bash
git grep -nI "PLATFORM_MNEMONIC\|AGENT_MNEMONIC\|mnemonic" -- . ':!*.md' ':!.env.example' || echo "clean"
```

**Done when:** `.env.local` is ignored and no secrets are staged/tracked.

---

## Step 2 - Commit the work

The repo currently has a large amount of uncommitted work (Phases 1-7 + the plan
02 audit fixes + these plans). Commit it in logical chunks (preferred) or one
clear commit. Suggested grouping:

```bash
git add src/server src/app src/utils src/__tests__ packages docs scripts \
        public vercel.json package.json package-lock.json tsconfig.json \
        README.md DEMO.md plans
git status   # review what is staged; ensure NO .env.local
git commit -m "$(cat <<'EOF'
Tempus: blockchain audit fixes, full Phase 1-7 features, tests, and completion plans

- Harden Algorand payment path (indexer retry, batch payment fix, result leak fix)
- Verify migrations, env, and on-chain setup runbooks under plans/
EOF
)"
```

> Do not amend or force-push. Only commit what you have verified. Never commit
> `.env.local`.

**Done when:** `git status` is clean (or only intentionally-untracked files
remain) and the commit exists.

---

## Step 3 - Push to GitHub

```bash
git push -u origin HEAD
```

(If the remote/branch is not set up, create the repo on GitHub first and add it as
`origin`.)

**Done when:** the branch is on GitHub.

---

## Step 4 - Import the project into Vercel

1. In the Vercel dashboard: **Add New -> Project -> Import** the GitHub repo.
2. Framework preset: **Next.js** (auto-detected). Root directory: the repo root
   (where `package.json` is). Build command and output are the Next defaults.
3. Do **not** deploy yet — set environment variables first (Step 5), or deploy and
   immediately add envs then redeploy.

**Done when:** the project is created in Vercel and linked to the repo.

---

## Step 5 - Set environment variables in Vercel

Add every variable from `.env.example` under **Project -> Settings ->
Environment Variables**, for the **Production** (and Preview, if you want PR
previews) environment. Use the SAME values as your verified `.env.local`, with two
changes noted below.

| Variable | Value for Vercel |
|----------|------------------|
| `DATABASE_URL` | same Neon URL (with `?sslmode=require`) |
| `PLATFORM_MNEMONIC` | same platform mnemonic (mark as sensitive) |
| `PLATFORM_ADDRESS` | same platform address |
| `ALGORAND_NETWORK` | `TESTNET` |
| `NEXT_PUBLIC_ALGORAND_NETWORK` | `TESTNET` (must be set — used in the browser by Pera) |
| `CRON_SECRET` | **NEW** production secret: `openssl rand -hex 32` |
| `NEXT_PUBLIC_APP_URL` | the deployed URL, e.g. `https://tempus-xxxx.vercel.app` |
| `ALGONODE_BASE_URL_TESTNET` | optional; leave unset to use default |

Notes:
- `NEXT_PUBLIC_*` vars are inlined at build time — if you change them you must
  redeploy.
- Generate a fresh `CRON_SECRET` for production (do not reuse the local
  placeholder). Vercel Cron automatically sends
  `Authorization: Bearer <CRON_SECRET>` to the cron path; the value Vercel uses is
  the one in this env var, so the cron route will authorize correctly.
- `NEXT_PUBLIC_APP_URL` may be unknown until the first deploy assigns a URL; set it
  after you know the URL, then redeploy (or set a custom domain first).

**Done when:** all required vars from `src/server/env.ts` are present in Vercel
Production, with `TESTNET` networks and a fresh `CRON_SECRET`.

---

## Step 6 - Deploy and confirm the build

1. Trigger a deploy (push a commit or click **Redeploy**).
2. Watch the build logs. It runs `next build` (same as plan 03 Step 5). If it
   fails on env access during build, confirm all required env vars are set for the
   environment being built.

**Done when:** the deployment is "Ready" with no build errors.

---

## Step 7 - Confirm the cron is active

1. In Vercel: **Project -> Settings -> Cron Jobs** — confirm a job for
   `/api/cron/cleanup` on schedule `* * * * *` (from `vercel.json`).
2. After a minute, check **Logs** (or **Cron Jobs -> last run**) for a 200
   response. You can also hit it manually with the production secret:

```bash
curl -s https://<deployed-url>/api/cron/cleanup \
  -H "Authorization: Bearer <PROD_CRON_SECRET>" | jq
```

Expected: `{ releasedClaims, expiredTasks, refundsQueued, outbox }` and a 200.
Without the header it must return 401:

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://<deployed-url>/api/cron/cleanup
# expect 401
```

**Done when:** the cron is scheduled and returns 200 with the secret, 401 without.

---

## Step 8 - Deployed smoke test

Hit the live URL for the basics (full endpoint matrix is plan 06):

```bash
BASE=https://<deployed-url>

# Pages (expect 200 HTML)
for p in "" dashboard status docs; do
  echo "$p -> $(curl -s -o /dev/null -w '%{http_code}' $BASE/$p)";
done

# Price (expect JSON with rate + surge)
curl -s $BASE/api/v1/price | jq

# 402 from the live API (expect HTTP 402 + payment instructions)
curl -s -o /tmp/live402.json -w "%{http_code}\n" -X POST $BASE/api/v1/task \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: live-$(date +%s)" \
  -d '{"description":"live smoke","taskType":"text","maxMinutes":1}'
jq . /tmp/live402.json
```

Expected: pages return 200; `/api/v1/price` returns the quote;
`POST /api/v1/task` returns 402 with `platformAddress` == your platform address
and `usdcAssetId` == 10458941.

Optionally run a **real** money loop against the deployed URL (repeat plan 04
Scenario A with `BASE` = deployed URL) to confirm production env + DB + chain all
work together. The worker can use the public `/dashboard` from a phone.

**Done when:** the deployed app serves all pages, returns a correct 402, and
(ideally) completes one real money loop in production.

---

## Verification checklist

- [ ] `.env.local` is git-ignored; no secrets committed.
- [ ] Work committed and pushed to GitHub.
- [ ] Vercel project imported, Next.js detected.
- [ ] All required env vars set in Vercel Production, `TESTNET`, fresh `CRON_SECRET`.
- [ ] Deployment "Ready" with no build errors.
- [ ] Cron `/api/cron/cleanup` scheduled; 200 with secret, 401 without.
- [ ] Smoke test: pages 200, `/api/v1/price` ok, `POST /api/v1/task` -> 402 with
      correct platform address + asset id.
- [ ] (ideal) One real money loop completed against the deployed URL.

---

## Rollback / if it fails

- **Build fails on Vercel but worked locally:** almost always missing/incorrect
  env vars for the built environment, or a `NEXT_PUBLIC_*` var not set. Add it and
  redeploy.
- **Pera does not connect on the deployed site:** `NEXT_PUBLIC_ALGORAND_NETWORK`
  not set to `TESTNET` at build time -> redeploy after setting it.
- **Cron returns 401 from Vercel itself:** the `CRON_SECRET` env var differs from
  what the route expects — they must be the same value; redeploy after fixing.
- **DB connection errors in production:** confirm `DATABASE_URL` includes
  `?sslmode=require` and the Neon project allows connections; Neon serverless
  driver is already used (`@neondatabase/serverless`).
- **Revert a bad deploy:** use Vercel's "Promote" on a previous good deployment;
  do not force-push to fix forward under time pressure.

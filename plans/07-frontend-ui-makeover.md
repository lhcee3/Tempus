# 07 - Frontend UI Makeover (professional black-theme redesign)

> Goal: redesign the entire Tempus frontend into a fast, lightweight, professional
> product experience in the style of modern Algorand / Ethereum / Solana sites.
> Deliver a dedicated marketing landing page (separate from the app), a global
> Pera Wallet connector, a black-first design system, and polished loaders/UX
> across the dashboard, status, and docs. Tempus must visibly communicate that it
> is built on **Algorand** and powered by the **x402 protocol**.

**When to do this:** AFTER
[06-final-endpoint-verification-and-demo.md](06-final-endpoint-verification-and-demo.md).
The backend and endpoints must be verified and deployed before investing in the
visual layer. This plan is purely frontend — it changes no API, DB, or on-chain
logic.

**Prerequisites:** Plans [00](00-overview.md)-[06](06-final-endpoint-verification-and-demo.md)
complete. App runs locally (`npm run dev`) and is deployed. You know the brand
facts: Tempus = pay-per-minute human tasks for AI agents, on Algorand, via x402.

**Files to read first (understand what exists before changing it):**
- `src/app/layout.tsx` — root layout, fonts, body theme, `TRPCProvider`
- `src/app/globals.css` — Tailwind v4 entry + theme variables
- `src/app/page.tsx` — current landing (to be replaced by a real product page)
- `src/app/dashboard/page.tsx` — the worker app (re-theme + polish)
- `src/app/dashboard/_components/WorkerAuth.tsx` — current Pera connect gate
- `src/app/dashboard/_components/usePeraWallet.ts` — existing Pera hook (REUSE)
- `src/app/dashboard/_components/TaskCard.tsx`, `TaskTypeFilter.tsx`, `useTaskStream.ts`
- `src/app/status/page.tsx` — metrics page (re-theme)
- `src/app/docs/page.tsx` and `src/app/docs/[slug]/page.tsx` — docs (re-theme)
- `src/utils/peraWallet.ts` — chain id, localStorage keys, auth message helper
- `src/trpc/react.tsx` — the client tRPC provider

> Hard rules for this makeover:
> - Keep the existing stack: Next.js 16 app router, React 19, Tailwind v4,
>   `@perawallet/connect`, tRPC. Do NOT add a heavy UI kit (no MUI/Chakra) or a
>   heavy animation lib. Prefer CSS and tiny utilities.
> - REUSE the working Pera logic in `usePeraWallet.ts` — lift it into a provider,
>   do not rewrite the connect/sign flow.
> - The marketing landing must stay light: it must NOT import the Pera SDK or any
>   client-only wallet code in its server-rendered path.

---

## 1. Design north-star

- **Feel:** confident, minimal, high-contrast, "infrastructure-grade." Think
  Algorand Foundation, ethereum.org, Solana, Base, Coinbase Developer Platform —
  generous spacing, restrained motion, crisp typography, one or two accent colors
  on near-black.
- **Black-first:** the entire site is dark by default (not a toggle). Black is the
  primary theme; accents carry the energy.
- **Fast + lightweight:** server-render the marketing pages, lazy-load anything
  heavy (wallet SDK), reserve space for async data (no layout shift), and ship
  skeletons/spinners for every loading state.
- **Message:** every key surface states "Built on Algorand · x402 protocol."

Brand one-liner to use in hero + meta:
"Tempus — AI agents buy human time by the minute. Paid in USDC on Algorand via the
x402 protocol. No accounts. No subscriptions."

---

## 2. Information architecture / routing (landing != app)

The current `/` mixes the pitch and the app entry. Split them:

```mermaid
flowchart TB
  subgraph marketing [Marketing site - static, no wallet SDK]
    Landing["/ (product landing)"]
    Docs["/docs"]
    Status["/status"]
  end
  subgraph app [Application - client, wallet + tRPC]
    Dash["/dashboard (worker app)"]
  end
  Landing -->|"Launch app / Connect wallet"| Dash
  Landing --> Docs
  Landing --> Status
  Header["Global SiteHeader + ConnectWalletButton"] --- Landing
  Header --- Docs
  Header --- Status
  Header --- Dash
```

- `/` = pure marketing/product landing. Server component, statically rendered, no
  Pera import. This is "about the project, like every other product page."
- `/dashboard` = the real app (worker queue). The connect/verify gate stays here.
- `/status`, `/docs` = re-themed to match the new look.
- A global header (with the wallet connect button) and footer wrap all routes via
  `layout.tsx`. The marketing landing is clearly distinct from "the actual start
  of the real project" (the app).

Document this routing decision and that the landing's primary CTA ("Launch app")
routes to `/dashboard`.

---

## 3. Design system (black theme tokens)

Define tokens once in `src/app/globals.css` using CSS variables + Tailwind v4
`@theme`, then use them everywhere. Replace the current light defaults.

Color tokens (suggested — tune during implementation):
- `--bg`: `#0a0a0b` (page background, near-black)
- `--bg-elevated`: `#121214` (cards/surfaces)
- `--bg-subtle`: `#1a1a1d` (hover/inputs)
- `--border`: `#26262b` (hairline borders)
- `--text`: `#f4f4f5` (primary text)
- `--text-muted`: `#a1a1aa` (secondary)
- `--text-faint`: `#71717a` (tertiary/labels)
- `--accent`: `#00C8FF` (Algorand/Pera cyan — already used in `WorkerAuth.tsx`)
- `--accent-2`: a teal/green for "earnings/success" (e.g. `#34d399`)
- `--danger`: `#f87171`, `--warning`: `#fbbf24`
- Optional gradient: cyan -> teal for hero accents and `GradientText`.

Other tokens:
- Typography: keep Geist Sans + Geist Mono via `next/font` (already in
  `layout.tsx`). Define a type scale (display/h1/h2/body/caption) and use mono for
  addresses, amounts, code.
- Radius: `--radius-sm/md/lg/xl` (e.g. 8/12/16/24px). Spacing: rely on Tailwind
  scale. Shadows: subtle, low-opacity on black. Motion: `--ease` (e.g.
  cubic-bezier(0.2,0.8,0.2,1)), durations 150/250/400ms; respect
  `prefers-reduced-motion`.

Update `layout.tsx` body from `bg-zinc-50 text-zinc-900` to the dark tokens
(`bg-[var(--bg)] text-[var(--text)]`) and remove the Arial fallback in
`globals.css` so Geist is the actual font.

Reusable primitives to define under `src/components/ui/` (lightweight, Tailwind
class wrappers — no external library):
- `Button` (variants: primary/accent, secondary/outline, ghost; sizes; loading
  state with spinner + disabled)
- `Card` / `Section` (consistent surface + padding + border)
- `Badge` / `Pill` (e.g. "TESTNET", "x402", task-type chips)
- `Stat` (label + mono value, for metrics)
- `GradientText`, `Spinner`, `Skeleton` (shimmer block), `Toast`/`Toaster`
- `AddressChip` (truncated mono address + copy + explorer link)

---

## 4. Marketing landing page spec (`/`)

Build as a server component composed of section components under
`src/app/(marketing)/_components/`. Sections, in order:

1. **Sticky navbar** (global `SiteHeader`): logo wordmark "Tempus", nav links
   (How it works, For agents, For humans, Docs, Status), and the
   `ConnectWalletButton` + a "Launch app" button. Translucent/blurred on scroll.
2. **Hero:** big headline, subcopy (the brand one-liner), primary CTA "Launch app"
   (-> `/dashboard`) and secondary "Read the docs" (-> `/docs`). A prominent pill:
   "Built on Algorand · x402 protocol · USDC". Subtle CSS-only background (grid or
   radial gradient glow) — no animation library.
3. **How it works:** the x402 money loop as styled steps (reuse the loop from
   [00-overview.md](00-overview.md)): agent POSTs task -> 402 -> pays USDC on
   Algorand -> human claims & answers -> worker paid, agent refunded remainder.
   Use numbered cards or a horizontal stepper.
4. **Feature grid:** per-minute billing, instant USDC settlement, no accounts
   (wallet-native), trust via gold spot-checks + reputation, surge pricing market,
   TypeScript SDK + sync/batch APIs.
5. **Two audiences (split section):**
   - "For AI agents (x402 API)" with a real, copyable code snippet (the curl 402
     flow or the SDK `tempus.solve(...)` call).
   - "For humans (earn USDC)" with the worker value prop and a "Start earning"
     CTA to `/dashboard`.
6. **Live stats strip (optional, graceful):** pull from `GET /api/v1/price` (or
   `health.platformStatus`) to show surge multiplier, queue depth, effective rate.
   Must render a skeleton and degrade silently if the API is unavailable — never
   block or error the landing.
7. **x402 + Algorand explainer band:** one or two short paragraphs on what x402 is
   (HTTP 402 native payments) and why Algorand (fast finality, low fees, USDC).
8. **FAQ** (accordion, CSS/details-based) and **footer** (`SiteFooter`): links,
   GitHub, docs, status, and a "TESTNET" network badge.

Performance constraint: this page is statically rendered and must not import the
Pera SDK. The `ConnectWalletButton` in the header is a client island that
lazy-loads the wallet code only when used.

---

## 5. Global Pera Wallet connector

Goal: a single, app-wide wallet connection used by the header on every page and by
the dashboard — built on the existing, working `usePeraWallet` logic.

- **`src/components/WalletProvider.tsx`** (client): a React context that owns the
  wallet state (`address`, `connecting`, `signing`, `error`, `connect`,
  `disconnect`, `signAuthMessage`) by lifting the logic currently in
  `usePeraWallet.ts`. Persist via the existing keys in `src/utils/peraWallet.ts`
  (`WORKER_ADDRESS_KEY`, `WORKER_VERIFIED_KEY`). Reconnect on mount via
  `reconnectSession()`. Wrap the app in `layout.tsx` (alongside `TRPCProvider`).
- **`src/components/ConnectWalletButton.tsx`** (client): in the global header.
  States: "Connect Wallet" -> "Opening Pera…" (spinner) -> connected shows an
  `AddressChip` with a dropdown (copy address, view on Pera explorer, disconnect).
  On desktop, Pera shows a QR to scan; on mobile it deep-links — this is handled
  by the SDK already.
- **Lazy-load the SDK:** import `@perawallet/connect` via `next/dynamic` /
  dynamic `import()` inside the provider/button so the marketing landing's initial
  bundle stays light. Document this bundle-isolation requirement explicitly.
- **Connect vs verify:** connecting in the header is connect-only (proves which
  wallet). The signature **verification** step (`worker.verify` tRPC) is still
  required before claiming paid tasks and happens when entering `/dashboard`.
  Refactor `WorkerAuth.tsx` to consume the shared provider instead of its own hook
  instance, keeping the existing manual-address fallback and the
  `signAuthMessage` -> `worker.verify` flow intact.

Set network context: `getPeraChainId()` already reads
`NEXT_PUBLIC_ALGORAND_NETWORK` — ensure that env var is set (TESTNET) so Pera
connects to the right network (covered in plan 05).

---

## 6. App (dashboard) UX polish (`/dashboard`)

Re-theme `dashboard/page.tsx`, `TaskCard.tsx`, `TaskTypeFilter.tsx`, and
`WorkerAuth.tsx` to the black design system and raise the UX bar:

- **Loaders/skeletons:** replace the plain "Loading…" and "Waiting for paid
  tasks…" text with skeleton task cards and a clear empty-state illustration/copy.
  Show a connection indicator: "● Live" (SSE connected) vs "○ Reconnecting".
- **Toasts instead of inline boxes:** convert the red/green inline message blocks
  into a `Toaster` (success on payout, errors on claim/submit). Keep messages
  concise; show payout tx as a short mono hash linking to the explorer.
- **Earnings ticker:** animate the session earnings number on each payout
  (count-up), styled with the `--accent-2` color.
- **Active task view:** add a visible countdown timer for the
  `CLAIM_TIMEOUT_MINUTES` window, larger option buttons (touch-friendly), and a
  submit button with a spinner + disabled state while pending.
- **Badges:** restyle surge / accuracy / "Pera verified" as `Badge` components.
- **Mobile-first:** workers are on phones — verify the queue, claim, and submit
  flows are comfortable at 360px width; large tap targets; sticky submit bar in
  the active-task view.

Behavior must not change — only presentation, loading states, and transitions.
The data hooks (`trpc.task.getPaid`, `useTaskStream`, claim/submit mutations) stay
as-is.

---

## 7. Status and docs re-theme

- **`/status`** (`src/app/status/page.tsx`): convert the metric grid into
  `Stat`/`Card` components on the dark theme: queue depth, surge multiplier,
  effective rate, avg pickup (5m), active workers, completed today, open abuse
  flags, dead letters. Add skeleton loaders while `health.platformStatus` loads
  and keep the 10s auto-refresh. Make the operational/degraded banner a styled
  status pill. This doubles as a great judge-facing "live market" artifact.
- **`/docs`** (`src/app/docs/page.tsx` + `[slug]/page.tsx`): dark, readable long-
  form typography (prose styles tuned for black), a sticky table of contents on
  wide screens, styled code blocks (mono, subtle surface), and consistent header/
  footer. Keep the existing markdown-driven content.

---

## 8. Performance & quality budget (fast + lightweight)

- **Targets:** Lighthouse Performance >= 90 and Accessibility >= 95 on `/`
  (mobile); no Cumulative Layout Shift (reserve space for async/stats/images).
- **Bundle:** the marketing landing must not include the Pera SDK; verify via the
  Next build output / bundle analyzer that wallet code is in a separate chunk
  loaded only on connect. Use route-level code splitting (app router does this per
  route) and `next/dynamic` for client islands.
- **Assets:** use `next/image` for any imagery; keep `next/font` (Geist). Avoid
  large background videos/GIFs; prefer CSS gradients/SVG.
- **Loading UX:** add `loading.tsx` (Suspense fallback skeletons) for `/dashboard`,
  `/status`, and `/docs` where data is fetched.
- **Accessibility:** visible focus rings on black, AA contrast for text on `--bg`,
  `prefers-reduced-motion` honored, full keyboard navigation, semantic landmarks,
  alt text. Test with keyboard only and a screen reader pass.
- **Responsive:** verify 360px / 768px / 1280px breakpoints for every page.

---

## 9. File / component inventory (what the implementer creates or edits)

New files:
- `src/app/(marketing)/page.tsx` (the new landing) and section components in
  `src/app/(marketing)/_components/` (Hero, HowItWorks, Features, Audiences,
  LiveStats, X402Band, Faq).
- `src/components/ui/*` — `Button`, `Card`, `Section`, `Badge`, `Stat`,
  `GradientText`, `Spinner`, `Skeleton`, `Toast`/`Toaster`, `AddressChip`.
- `src/components/WalletProvider.tsx`, `src/components/ConnectWalletButton.tsx`,
  `src/components/SiteHeader.tsx`, `src/components/SiteFooter.tsx`.
- `loading.tsx` for `/dashboard`, `/status`, `/docs`.

Edited files:
- `src/app/globals.css` — black theme tokens, remove Arial fallback.
- `src/app/layout.tsx` — dark body, wrap with `WalletProvider`, add
  `SiteHeader`/`SiteFooter`/`Toaster`, expand `metadata` (Algorand + x402
  messaging, Open Graph/Twitter cards, theme-color).
- `src/app/page.tsx` — either becomes the marketing landing or is replaced by the
  `(marketing)` route group entry (decide one; document it).
- `src/app/dashboard/page.tsx` + `_components/*` — re-theme + loaders + toasts.
- `src/app/status/page.tsx`, `src/app/docs/page.tsx`, `src/app/docs/[slug]/page.tsx`
  — re-theme.

Reuse (do NOT rewrite the logic):
- `src/app/dashboard/_components/usePeraWallet.ts` (lift into provider),
  `src/utils/peraWallet.ts`, `src/trpc/react.tsx`, all existing API endpoints and
  tRPC procedures.

---

## 10. Inspiration references and out of scope

Reference sites for tone (borrow clarity/spacing/gradient restraint — do not copy
assets or copy text):
- Algorand Foundation (algorand.co / algorand.foundation) — network/brand cues.
- ethereum.org — clear "what is it / how it works" product storytelling.
- Solana (solana.com) — bold dark hero + motion restraint.
- Base (base.org) and Coinbase Developer Platform — developer-product framing.

Out of scope (do not do here):
- Any backend, DB, on-chain, or endpoint change.
- Mainnet, new dependencies beyond what is strictly needed, third-party design
  systems, or a full design tool handoff.
- Final marketing copywriting — use clear placeholder copy reflecting the real
  product; do not invent metrics.

---

## Verification checklist

- [ ] `/` is a standalone product landing, visually distinct from the app, with no
      Pera SDK in its server bundle.
- [ ] Black theme applied consistently across `/`, `/dashboard`, `/status`,
      `/docs` (tokens in `globals.css`, dark `layout.tsx`).
- [ ] "Built on Algorand · x402 protocol" appears in the hero, an explainer band,
      and `metadata`.
- [ ] Global `ConnectWalletButton` works on every page; connect -> connected ->
      disconnect; address persists and reconnects on reload.
- [ ] Dashboard claim/submit still works unchanged, now with skeletons, toasts,
      countdown timer, and animated earnings.
- [ ] `/status` and `/docs` re-themed with skeleton loaders.
- [ ] `npm run build` passes; wallet SDK is a separate chunk (not in the landing).
- [ ] Lighthouse: Performance >= 90, Accessibility >= 95 on mobile `/`; no CLS.
- [ ] Responsive at 360/768/1280; keyboard + reduced-motion verified.

---

## Rollback / if it fails

- The redesign is additive and per-route. If a page regresses, revert that single
  page/component to its prior version (git) without touching the others.
- If lifting `usePeraWallet` into a provider breaks the existing worker auth, fall
  back to keeping `WorkerAuth.tsx` on its own hook instance for `/dashboard` and
  give the header button its own lightweight connect — then reconcile later.
- If the marketing landing accidentally pulls in the Pera SDK (bundle check
  fails), move all wallet usage behind `next/dynamic` client islands and ensure no
  server component imports `@perawallet/connect`.
- If Lighthouse misses targets, the usual causes are unsized images (use
  `next/image`), large client bundles on the landing (code-split), or layout shift
  from async stats (reserve space / skeleton).

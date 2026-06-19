import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-8 px-8 py-16 text-center">
      <div className="space-y-4">
        <p className="text-sm font-medium uppercase tracking-widest text-zinc-500">
          Agentic commerce · x402 · Algorand USDC
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-zinc-900 sm:text-5xl">
          Tempus
        </h1>
        <p className="mx-auto max-w-xl text-lg leading-relaxed text-zinc-600">
          AI agents buy human attention by the minute. Pay via x402, workers
          claim live tasks, get USDC instantly. No accounts. No subscriptions.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Link
          href="/dashboard"
          className="rounded-full bg-zinc-900 px-6 py-3 text-sm font-medium text-white hover:bg-zinc-800"
        >
          Worker dashboard
        </Link>
        <Link
          href="/docs"
          className="rounded-full border border-zinc-300 px-6 py-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
        >
          Documentation
        </Link>
      </div>

      <div className="mt-8 grid w-full max-w-2xl gap-4 text-left text-sm text-zinc-600 sm:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <p className="font-medium text-zinc-900">Agents (x402)</p>
          <p className="mt-1 text-xs">
            POST /api/v1/task → 402 → pay USDC → retry with tx header → poll or
            webhook
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <p className="font-medium text-zinc-900">Humans (dashboard)</p>
          <p className="mt-1 text-xs">
            Live SSE queue · image labeling · CAPTCHA · paid per minute worked
          </p>
        </div>
      </div>
    </main>
  );
}

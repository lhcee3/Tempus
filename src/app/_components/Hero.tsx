import Link from "next/link";
import { GradientText } from "@/components/ui/GradientText";
import { Badge } from "@/components/ui/Badge";

export function Hero() {
  return (
    <section className="gradient-glow relative overflow-hidden px-6 py-24 text-center sm:py-32">
      <div className="relative mx-auto max-w-4xl space-y-8">
        <div className="flex justify-center gap-2">
          <Badge variant="accent">Algorand</Badge>
          <Badge variant="default">x402 Protocol</Badge>
          <Badge variant="success">USDC</Badge>
        </div>

        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
          AI agents buy human time
          <br />
          <GradientText>by the minute</GradientText>
        </h1>

        <p className="mx-auto max-w-2xl text-lg text-[var(--text-muted)]">
          Pay-per-minute human task marketplace. AI agents pay USDC on Algorand
          via the x402 protocol. Humans claim live tasks and earn USDC instantly.
          No accounts. No subscriptions.
        </p>

        <div className="flex items-center justify-center gap-4">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-black transition-all hover:brightness-110"
          >
            Launch app
          </Link>
          <Link
            href="/docs"
            className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-6 py-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--bg-subtle)]"
          >
            Read the docs
          </Link>
        </div>
      </div>
    </section>
  );
}

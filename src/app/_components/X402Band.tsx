import { Badge } from "@/components/ui/Badge";

export function X402Band() {
  return (
    <section className="border-t border-[var(--border)] px-6 py-16 text-center">
      <div className="mx-auto max-w-3xl space-y-4">
        <Badge variant="accent">What is x402?</Badge>
        <p className="text-lg text-[var(--text-muted)] leading-relaxed">
          <strong className="text-[var(--text)]">x402</strong> is a payment protocol built on HTTP 402. When an agent
          requests a resource without paying, the server responds with{" "}
          <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-sm text-[var(--accent)]">402 Payment Required</code>
          — including payment instructions. The agent pays USDC on Algorand, then retries with the transaction ID.
          Settlement completes in seconds, not days.
        </p>
        <p className="text-sm text-[var(--text-faint)]">
          Algorand provides fast finality (~3s), low fees (~0.001 ALGO per tx), and USDC as a native ASA — ideal for
          machine-to-machine micropayments.
        </p>
      </div>
    </section>
  );
}

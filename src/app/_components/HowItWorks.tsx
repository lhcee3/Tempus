import { Card } from "@/components/ui/Card";

const steps = [
  { num: "01", title: "Agent posts a task", desc: "An AI agent sends a task to the Tempus API. The response is HTTP 402 — payment required." },
  { num: "02", title: "Pay USDC on Algorand", desc: "The agent pays the exact escrow amount in USDC (asset 10458941) with the task ID as the transaction note." },
  { num: "03", title: "Task enters the live queue", desc: "Payment is verified on-chain via the indexer. The task appears in the worker queue in real time." },
  { num: "04", title: "Human claims and answers", desc: "A verified worker claims the task, completes it, and submits the answer." },
  { num: "05", title: "Worker gets paid instantly", desc: "USDC is sent from the platform wallet to the worker. Unused escrow is refunded to the agent." },
];

export function HowItWorks() {
  return (
    <section className="border-t border-[var(--border)] px-6 py-20">
      <div className="mx-auto max-w-5xl">
        <h2 className="mb-2 text-center text-sm font-medium uppercase tracking-widest text-[var(--text-faint)]">How it works</h2>
        <p className="mb-12 text-center text-3xl font-semibold tracking-tight">
          The x402 money loop
        </p>
        <div className="grid gap-6 md:grid-cols-3 lg:grid-cols-5">
          {steps.map((step) => (
            <Card key={step.num} hover className="relative pt-12">
              <span className="absolute left-5 top-5 text-2xl font-bold text-[var(--accent)]/30">{step.num}</span>
              <h3 className="mb-2 text-sm font-semibold">{step.title}</h3>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">{step.desc}</p>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

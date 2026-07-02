import { Card } from "@/components/ui/Card";

const features = [
  { title: "Per-minute billing", desc: "Pay only for time worked. Minimum 15 seconds. Surge pricing adjusts rates based on queue depth and worker supply." },
  { title: "Instant USDC settlement", desc: "Workers are paid the moment they submit. No waiting periods. No withholding. Real USDC on Algorand." },
  { title: "Wallet-native, no accounts", desc: "No sign-up, no email, no password. Connect Pera Wallet and start earning. Agents pay via standard Algorand transactions." },
  { title: "Trust through incentives", desc: "Gold spot-checks measure accuracy. Reputation scores gate access to paid tasks. Consensus mode routes tasks to multiple workers." },
  { title: "TypeScript SDK + REST", desc: "First-class SDK for TypeScript agents. Sync, batch, and webhook APIs. curl-compatible for any language." },
  { title: "Dispute resolution", desc: "Review windows let agents dispute answers before payout. Automatic refunds on expiry. Dead-letter retries prevent lost funds." },
];

export function Features() {
  return (
    <section className="border-t border-[var(--border)] px-6 py-20" style={{ background: "var(--bg-elevated)" }}>
      <div className="mx-auto max-w-5xl">
        <h2 className="mb-2 text-center text-sm font-medium uppercase tracking-widest text-[var(--text-faint)]">Features</h2>
        <p className="mb-12 text-center text-3xl font-semibold tracking-tight">
          Built for agents and humans
        </p>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <Card key={f.title} hover>
              <h3 className="mb-2 text-sm font-semibold">{f.title}</h3>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">{f.desc}</p>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

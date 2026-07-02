import Link from "next/link";

export default function DocsIndexPage() {
  return (
    <main className="mx-auto max-w-3xl px-8 py-16">
      <Link href="/" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)]">
        ← Tempus
      </Link>
      <h1 className="mt-6 text-3xl font-semibold text-[var(--text)]">Documentation</h1>
      <p className="mt-2 text-[var(--text-muted)]">
        Pay-per-minute human tasks for AI agents. Start here.
      </p>

      <ul className="mt-10 flex flex-col gap-4">
        {[
          {
            href: "/docs/architecture",
            file: "docs/architecture.md",
            title: "Architecture",
            desc: "System overview, layers, and component diagrams",
          },
          {
            href: "/docs/agent-flow",
            file: "docs/agent-flow.md",
            title: "Agent flow (x402)",
            desc: "How machines create tasks, pay, and receive answers",
          },
          {
            href: "/docs/payments-and-tasks",
            file: "docs/payments-and-tasks.md",
            title: "Payments & tasks",
            desc: "Per-minute billing, escrow, refunds, task types",
          },
          {
            href: "/docs/worker-dashboard",
            file: "docs/worker-dashboard.md",
            title: "Worker dashboard",
            desc: "Live queue, claiming, and submitting answers",
          },
        ].map((doc) => (
          <li key={doc.href}>
            <Link
              href={doc.href}
              className="block rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-5 transition-colors hover:border-[var(--accent)]/30"
            >
              <p className="font-medium text-[var(--text)]">{doc.title}</p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">{doc.desc}</p>
              <p className="mt-2 font-mono text-xs text-[var(--text-faint)]">{doc.file}</p>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

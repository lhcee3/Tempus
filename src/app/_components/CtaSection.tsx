import Link from "next/link";
import { GradientText } from "@/components/ui/GradientText";

export function CtaSection() {
  return (
    <section className="border-t border-[var(--border)] px-6 py-20 text-center">
      <div className="mx-auto max-w-2xl space-y-6">
        <h2 className="text-3xl font-semibold tracking-tight">
          Ready to <GradientText>ship</GradientText>?
        </h2>
        <p className="text-[var(--text-muted)]">
          Launch the worker dashboard, read the API docs, or clone the repo and run it yourself.
        </p>
        <div className="flex items-center justify-center gap-4">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-black transition-all hover:brightness-110"
          >
            Launch app
          </Link>
          <Link
            href="https://github.com/aneeshg-zeto/tempus"
            className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-6 py-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--bg-subtle)]"
          >
            GitHub
          </Link>
        </div>
      </div>
    </section>
  );
}

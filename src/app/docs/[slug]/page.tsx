import Link from "next/link";
import { readFileSync } from "fs";
import { join } from "path";
import { notFound } from "next/navigation";

const DOCS = {
  architecture: "architecture.md",
  "agent-flow": "agent-flow.md",
  "payments-and-tasks": "payments-and-tasks.md",
  "worker-dashboard": "worker-dashboard.md",
} as const;

type DocSlug = keyof typeof DOCS;

function loadDoc(slug: DocSlug): string {
  const file = join(process.cwd(), "docs", DOCS[slug]);
  try {
    return readFileSync(file, "utf-8");
  } catch {
    notFound();
  }
}

/** Minimal markdown → HTML for docs (headings, code, mermaid blocks, links) */
function renderMarkdown(md: string): string {
  return md
    .replace(/^### (.*)$/gm, '<h3 class="mt-6 text-lg font-medium text-[var(--text)]">$1</h3>')
    .replace(/^## (.*)$/gm, '<h2 class="mt-8 text-xl font-semibold text-[var(--text)]">$1</h2>')
    .replace(/^# (.*)$/gm, '<h1 class="text-3xl font-semibold text-[var(--text)]">$1</h1>')
    .replace(/\*\*(.*?)\*\*/g, '<strong class="text-[var(--text)]">$1</strong>')
    .replace(/`([^`]+)`/g, '<code class="rounded bg-[var(--bg-subtle)] px-1 text-sm text-[var(--accent)]">$1</code>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="text-[var(--accent)] underline hover:brightness-110">$1</a>')
    .replace(
      /```mermaid\n([\s\S]*?)```/g,
      '<pre class="my-4 overflow-x-auto rounded-lg bg-[var(--bg-elevated)] p-4 text-xs text-[var(--accent-2)]"><code>$1</code></pre>',
    )
    .replace(
      /```(\w*)\n([\s\S]*?)```/g,
      '<pre class="my-4 overflow-x-auto rounded-lg bg-[var(--bg-subtle)] p-4 text-sm text-[var(--text)]"><code>$2</code></pre>',
    )
    .replace(/^- (.*)$/gm, '<li class="ml-4 list-disc text-[var(--text-muted)]">$1</li>')
    .replace(/\n\n/g, '</p><p class="mt-3 text-[var(--text-muted)]">')
    .replace(/^<p/, "<p")
    .concat("</p>");
}

export function generateStaticParams() {
  return Object.keys(DOCS).map((slug) => ({ slug }));
}

export default async function DocPage({
  params,
}: {
  params: Promise<{ slug: DocSlug }>;
}) {
  const { slug } = await params;
  if (!(slug in DOCS)) notFound();

  const content = loadDoc(slug);

  return (
    <main className="mx-auto max-w-3xl px-8 py-16">
      <Link href="/docs" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)]">
        ← Documentation
      </Link>
      <article
        className="mt-8 max-w-none"
        dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }}
      />
      <p className="mt-12 text-xs text-[var(--text-faint)]">
        Source: docs/{DOCS[slug]}
      </p>
    </main>
  );
}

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
    .replace(/^### (.*)$/gm, "<h3 class=\"mt-6 text-lg font-medium\">$1</h3>")
    .replace(/^## (.*)$/gm, "<h2 class=\"mt-8 text-xl font-semibold\">$1</h2>")
    .replace(/^# (.*)$/gm, "<h1 class=\"text-3xl font-semibold\">$1</h1>")
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code class=\"rounded bg-zinc-100 px-1 text-sm\">$1</code>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "<a href=\"$2\" class=\"text-blue-600 underline\">$1</a>")
    .replace(
      /```mermaid\n([\s\S]*?)```/g,
      "<pre class=\"my-4 overflow-x-auto rounded-lg bg-zinc-900 p-4 text-xs text-green-300\"><code>$1</code></pre>",
    )
    .replace(
      /```(\w*)\n([\s\S]*?)```/g,
      "<pre class=\"my-4 overflow-x-auto rounded-lg bg-zinc-100 p-4 text-sm\"><code>$2</code></pre>",
    )
    .replace(/^- (.*)$/gm, "<li class=\"ml-4 list-disc\">$1</li>")
    .replace(/\n\n/g, "</p><p class=\"mt-3 text-zinc-700\">")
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
      <Link href="/docs" className="text-sm text-zinc-500 hover:text-zinc-700">
        ← Documentation
      </Link>
      <article
        className="prose prose-zinc mt-8 max-w-none"
        dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }}
      />
      <p className="mt-12 text-xs text-zinc-400">
        Source: docs/{DOCS[slug]}
      </p>
    </main>
  );
}

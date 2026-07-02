import Link from "next/link";
import { Badge } from "@/components/ui/Badge";

export function SiteFooter() {
  return (
    <footer className="border-t border-[var(--border)]" style={{ background: "var(--bg)" }}>
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 sm:flex-row">
        <div className="flex items-center gap-3 text-xs text-[var(--text-faint)]">
          <span>Tempus</span>
          <span>·</span>
          <Link href="/docs" className="hover:text-[var(--text-muted)] transition-colors">
            Docs
          </Link>
          <span>·</span>
          <Link href="/status" className="hover:text-[var(--text-muted)] transition-colors">
            Status
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <Badge variant="testnet">TESTNET</Badge>
          <span className="text-[11px] text-[var(--text-faint)]">
            Built on Algorand · x402 protocol · USDC
          </span>
        </div>
      </div>
    </footer>
  );
}

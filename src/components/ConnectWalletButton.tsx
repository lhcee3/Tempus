"use client";

import { useWallet } from "@/components/WalletProvider";
import { Button } from "@/components/ui/Button";
import { AddressChip } from "@/components/ui/AddressChip";
import { useState, useRef, useEffect } from "react";

export function ConnectWalletButton() {
  const { address, connecting, connected, disconnect, connect } = useWallet();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  if (!connected) {
    return (
      <Button variant="secondary" size="sm" loading={connecting} onClick={connect}>
        {connecting ? "Opening Pera…" : "Connect Wallet"}
      </Button>
    );
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text)] hover:bg-[var(--bg-subtle)] transition-colors"
      >
        <span className="h-2 w-2 rounded-full bg-[var(--accent-2)]" />
        <AddressChip address={address ?? ""} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-48 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-elevated)] py-1 shadow-xl z-50">
          <button
            onClick={() => { navigator.clipboard.writeText(address ?? ""); setOpen(false); }}
            className="w-full px-4 py-2 text-left text-sm text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)] transition-colors"
          >
            Copy address
          </button>
          <button
            onClick={() => { disconnect(); setOpen(false); }}
            className="w-full px-4 py-2 text-left text-sm text-[var(--danger)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}

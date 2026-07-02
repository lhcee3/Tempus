"use client";

import { useState } from "react";

interface AddressChipProps {
  address: string;
  explorerUrl?: string;
  className?: string;
}

function truncateAddress(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function AddressChip({ address, explorerUrl, className }: AddressChipProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(address).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <span className={`inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)] ${className ?? ""}`}>
      <button
        onClick={handleCopy}
        className="hover:text-[var(--text)] transition-colors"
        title="Copy address"
      >
        {truncateAddress(address)}
      </button>
      {copied && <span className="text-[var(--accent-2)] text-[10px]">copied</span>}
      {explorerUrl && (
        <a
          href={explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-[var(--accent)] transition-colors"
          title="View on explorer"
        >
          ↗
        </a>
      )}
    </span>
  );
}

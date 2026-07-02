import type { ReactNode } from "react";

interface StatProps {
  label: string;
  value: ReactNode;
  mono?: boolean;
  className?: string;
}

export function Stat({ label, value, mono, className }: StatProps) {
  return (
    <div className={`space-y-0.5 ${className ?? ""}`}>
      <div className="text-xs text-[var(--text-faint)] uppercase tracking-wider">{label}</div>
      <div className={`text-lg font-semibold text-[var(--text)] ${mono ? "font-mono" : ""}`}>
        {value}
      </div>
    </div>
  );
}

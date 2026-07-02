import type { ReactNode } from "react";

type BadgeVariant = "default" | "accent" | "success" | "warning" | "danger" | "testnet";

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const badgeVariants: Record<BadgeVariant, string> = {
  default: "bg-[var(--bg-subtle)] text-[var(--text-muted)]",
  accent: "bg-[var(--accent)]/10 text-[var(--accent)]",
  success: "bg-[var(--accent-2)]/10 text-[var(--accent-2)]",
  warning: "bg-[var(--warning)]/10 text-[var(--warning)]",
  danger: "bg-[var(--danger)]/10 text-[var(--danger)]",
  testnet: "bg-yellow-500/10 text-yellow-400",
};

export function Badge({ children, variant = "default", className }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider ${badgeVariants[variant]} ${className ?? ""}`}
    >
      {children}
    </span>
  );
}

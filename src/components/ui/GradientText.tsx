import type { ReactNode } from "react";

interface GradientTextProps {
  children: ReactNode;
  className?: string;
  from?: string;
  to?: string;
}

export function GradientText({
  children,
  className,
  from = "var(--accent)",
  to = "var(--accent-2)",
}: GradientTextProps) {
  return (
    <span
      className={`bg-clip-text text-transparent ${className ?? ""}`}
      style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
    >
      {children}
    </span>
  );
}

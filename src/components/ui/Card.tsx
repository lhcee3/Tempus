import type { HTMLAttributes, ReactNode } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  hover?: boolean;
}

export function Card({ children, hover, className, ...props }: CardProps) {
  return (
    <div
      className={`rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-elevated)] p-5 transition-colors ${hover ? "hover:border-[var(--accent)]/30" : ""} ${className ?? ""}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardSection({ children, className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`space-y-1 ${className ?? ""}`} {...props}>
      {children}
    </div>
  );
}

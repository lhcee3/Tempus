interface SkeletonProps {
  className?: string;
  width?: string | number;
  height?: string | number;
  rounded?: boolean;
}

export function Skeleton({ className, width, height = 20, rounded = true }: SkeletonProps) {
  return (
    <div
      className={`animate-pulse bg-[var(--bg-subtle)] ${rounded ? "rounded-[var(--radius-sm)]" : ""} ${className ?? ""}`}
      style={{ width, height }}
    />
  );
}

export function SkeletonCard() {
  return (
    <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-elevated)] p-5">
      <Skeleton height={16} width="60%" />
      <Skeleton height={12} width="90%" />
      <Skeleton height={12} width="40%" />
    </div>
  );
}

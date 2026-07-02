interface SpinnerProps {
  size?: number;
  className?: string;
}

export function Spinner({ size = 20, className }: SpinnerProps) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-[var(--accent)]/30 border-t-[var(--accent)] ${className ?? ""}`}
      style={{ width: size, height: size }}
    />
  );
}

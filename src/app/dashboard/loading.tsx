export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-8" style={{ background: "var(--bg)" }}>
      <div className="h-8 w-48 rounded" style={{ background: "var(--bg-subtle)" }} />
      <div className="grid gap-4">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-24 animate-pulse rounded-xl"
            style={{ background: "var(--bg-elevated)" }}
          />
        ))}
      </div>
    </div>
  );
}

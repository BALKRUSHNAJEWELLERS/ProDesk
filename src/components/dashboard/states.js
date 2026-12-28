import { Card } from "@/components/ui/Card";

/** Loading skeleton used by every dashboard segment's loading.js. */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading">
      <div className="h-8 w-56 animate-pulse rounded bg-ink-100" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-card bg-ink-100" />
        ))}
      </div>
      <Card className="h-64 animate-pulse bg-ink-100" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

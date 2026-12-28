import { fmtLimit, LIMITS } from "@/lib/billing";

/** How much of its plan a practice uses. `usage`: { members: { used, limit }, storageMb: …, clients: … }. */
export function PlanUsage({ usage }) {
  return (
    <ul className="space-y-4">
      {Object.entries(LIMITS).map(([kind, { label }]) => {
        const { used, limit } = usage[kind];
        const share = limit ? Math.min(100, (used / limit) * 100) : 0;
        const over = limit != null && used >= limit;
        return (
          <li key={kind} className="text-sm">
            <div className="flex justify-between gap-4">
              <span className="font-medium">{label}</span>
              <span className="text-ink-700">
                {limit == null
                  ? `${fmtLimit(kind, used)} used, no limit`
                  : `${fmtLimit(kind, used)} of ${fmtLimit(kind, limit)}`}
                {over && <strong className="ml-1 text-warn">(full)</strong>}
              </span>
            </div>
            {limit != null && (
              <div className="mt-1.5 h-2 rounded-full bg-sky-100" aria-hidden>
                <div
                  className={`h-2 rounded-full ${over ? "bg-warn" : "bg-royal-600"}`}
                  style={{ width: `${share}%` }}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { StatusBadge } from "./StatusBadge";

/** How many there are in each state. `data`: { STATUS: count }; `label` replaces the badge for other keys. */
export function StatusCounts({ title, description, data, label }) {
  return (
    <Card>
      <CardHeader title={title} description={description} />
      <CardBody>
        {Object.keys(data).length ? (
          <ul className="space-y-2 text-sm">
            {Object.entries(data).map(([k, v]) => (
              <li key={k} className="flex items-center justify-between gap-3">
                {label ? <span>{label(k)}</span> : <StatusBadge status={k} />}
                <span className="font-medium">{v}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-500">Nothing in this period.</p>
        )}
      </CardBody>
    </Card>
  );
}

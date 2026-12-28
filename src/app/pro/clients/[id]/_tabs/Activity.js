import { History } from "lucide-react";
import { EmptyState } from "@/components/ui/Extras";
import { Card, CardHeader } from "@/components/ui/Card";
import { listActivity } from "@/server/modules/messaging";
import { fmtDateTime } from "@/lib/format";

export async function ActivityTab({ ctx, client }) {
  const { items } = await listActivity(ctx, { clientRecordId: client.id }, { limit: 100 });
  return (
    <Card className="max-w-3xl">
      <CardHeader title="Activity history" description="The latest 100 events, newest first." />
      {items.length ? (
        <ol className="divide-y divide-ink-100">
          {items.map((a) => (
            <li key={a.id} className="px-5 py-3 text-sm">
              <p className="break-words text-ink-900">{a.summary}</p>
              <p className="text-ink-500">
                {a.actorName ? `${a.actorName} · ` : ""}
                {fmtDateTime(a.createdAt)}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState icon={History} title="No activity yet" text="Changes to this client are recorded here." />
      )}
    </Card>
  );
}

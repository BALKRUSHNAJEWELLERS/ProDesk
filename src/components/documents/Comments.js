import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { fmtDateTime } from "@/lib/format";

/** Discussion on one document. `team` also shows which comments the client can read. */
export function Comments({ items, description, team, endpoint, fields, workspaceId, submitLabel }) {
  return (
    <Card>
      <CardHeader title="Comments" description={description} />
      <CardBody className="space-y-5">
        {items.length ? (
          <ul className="space-y-4">
            {items.map((c) => (
              <li key={c.id} className="text-sm">
                <p className="flex flex-wrap items-center gap-2 text-ink-500">
                  <span className="font-medium text-ink-900">{c.author}</span>
                  {fmtDateTime(c.createdAt)}
                  {team && (
                    <Badge tone={c.clientVisible ? "info" : "neutral"}>
                      {c.clientVisible ? "Client can see" : "Team only"}
                    </Badge>
                  )}
                </p>
                <p className="mt-1 break-words whitespace-pre-line text-ink-900">{c.body}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-500">No comments yet.</p>
        )}
        {fields && (
          <ApiForm
            endpoint={endpoint}
            workspaceId={workspaceId}
            submitLabel={submitLabel ?? "Add comment"}
            successMessage="Comment added"
            resetOnSuccess
            fields={fields}
          />
        )}
      </CardBody>
    </Card>
  );
}

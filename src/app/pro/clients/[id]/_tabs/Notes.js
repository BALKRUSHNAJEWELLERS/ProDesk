import { StickyNote } from "lucide-react";
import { EmptyState } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { Disclosure } from "@/components/dashboard/Disclosure";
import { listNotes } from "@/server/modules/clients";
import { can } from "@/server/policy";
import { fmtDateTime } from "@/lib/format";

const body = (value) => [{ name: "body", label: "Note", type: "textarea", required: true, value }];

export async function NotesTab({ ctx, client }) {
  const { items } = await listNotes(ctx, client.id, { limit: 100 });
  const canEdit = can(ctx.role, "clients:write");
  const endpoint = `/api/clients/${client.id}/notes`;
  return (
    <div className="max-w-3xl space-y-4">
      {canEdit && (
        <Card>
          <CardHeader title="Add a note" description="Only your team can see notes. The client never does." />
          <CardBody>
            <ApiForm
              endpoint={endpoint}
              workspaceId={ctx.workspaceId}
              submitLabel="Add note"
              successMessage="Note added"
              queueLabel="Note"
              resetOnSuccess
              fields={body()}
            />
          </CardBody>
        </Card>
      )}
      {!items.length && (
        <Card>
          <EmptyState icon={StickyNote} title="No notes yet" text="Calls, decisions and reminders go here." />
        </Card>
      )}
      {items.map((n) => (
        <Card key={n.id} className="space-y-3 p-5">
          <p className="text-sm text-ink-500">
            {n.authorName} · {fmtDateTime(n.createdAt)}
          </p>
          <p className="whitespace-pre-line break-words text-sm text-ink-900">{n.body}</p>
          {canEdit && n.authorId === ctx.user.id && (
            <Disclosure label="Edit note">
              <ApiForm
                key={String(n.updatedAt)}
                endpoint={`${endpoint}/${n.id}`}
                method="PATCH"
                workspaceId={ctx.workspaceId}
                submitLabel="Save note"
                fields={body(n.body)}
              />
            </Disclosure>
          )}
          {canEdit && (n.authorId === ctx.user.id || can(ctx.role, "clients:delete")) && (
            <ApiButton
              endpoint={`${endpoint}/${n.id}`}
              method="DELETE"
              label="Delete"
              confirm="Delete this note? This cannot be undone."
              workspaceId={ctx.workspaceId}
            />
          )}
        </Card>
      ))}
    </div>
  );
}

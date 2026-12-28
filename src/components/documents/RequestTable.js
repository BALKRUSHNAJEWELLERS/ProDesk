import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { UploadButton } from "@/components/dashboard/UploadButton";
import { categoryLabel, waitsForClient } from "@/lib/documents";
import { fmtDate } from "@/lib/format";

/** The practice's list of document requests. `names` (client id -> name) adds a client column. */
export function RequestTable({ rows, names, workspaceId, title, canWrite, canRequest, empty }) {
  return (
    <ListCard
      title={title}
      rows={rows}
      empty={
        empty ?? {
          icon: FileQuestion,
          title: "Nothing requested",
          text: "Ask for documents, or start a workflow that does.",
        }
      }
      columns={[
        {
          key: "title",
          header: "Request",
          render: (r) => (
            <>
              {r.fulfilledById ? (
                <Link
                  href={`/pro/documents/${r.fulfilledById}`}
                  className="font-medium text-royal-700 hover:underline"
                >
                  {r.title}
                </Link>
              ) : (
                r.title
              )}
              <span className="block text-xs text-ink-500">
                {[categoryLabel(r.category), r.description].filter(Boolean).join(" · ")}
              </span>
              {r.reviewNote && <span className="block text-xs text-danger">Rejected: {r.reviewNote}</span>}
            </>
          ),
        },
        names && { key: "client", header: "Client", render: (r) => names[r.clientRecordId] ?? "Client" },
        { key: "dueAt", header: "Due", render: (r) => fmtDate(r.dueAt) || "No date" },
        { key: "state", header: "Status", render: (r) => <StatusBadge status={r.state} /> },
        {
          key: "act",
          header: "",
          render: (r) =>
            waitsForClient(r.state) ? (
              <span className="flex flex-wrap justify-end gap-2">
                {canWrite && r.state === "OPEN" && (
                  <UploadButton
                    label="Received"
                    thenEndpoint={`/api/document-requests/${r.id}/fulfil`}
                    workspaceId={workspaceId}
                  />
                )}
                {canRequest && (
                  <ApiButton
                    endpoint={`/api/document-requests/${r.id}`}
                    body={{ status: "CANCELLED" }}
                    label="Cancel"
                    confirm="Stop asking the client for this document?"
                    workspaceId={workspaceId}
                  />
                )}
              </span>
            ) : null,
        },
      ].filter(Boolean)}
    />
  );
}

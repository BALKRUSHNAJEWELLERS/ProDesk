import Link from "next/link";
import { CircleCheck, FileQuestion } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { UploadButton } from "@/components/dashboard/UploadButton";
import { requireClient } from "@/server/page-session";
import { listOwnRequests, listOwnWaiting } from "@/server/modules/portal-documents";
import { categoryLabel, waitsForClient } from "@/lib/documents";
import { fmtDate } from "@/lib/format";

export const metadata = { title: "Document requests" };

const title = {
  key: "title",
  header: "Request",
  render: (r) => (
    <>
      {r.documentId ? (
        <Link
          href={`/client/documents/${r.documentId}`}
          className="font-medium text-royal-700 hover:underline"
        >
          {r.title}
        </Link>
      ) : (
        <span className="font-medium">{r.title}</span>
      )}
      <span className="block text-xs text-ink-500">
        {[categoryLabel(r.category), r.description].filter(Boolean).join(" · ")}
      </span>
      {r.reviewNote && <span className="block text-xs text-danger">Please replace: {r.reviewNote}</span>}
    </>
  ),
};
const from = { key: "from", header: "From", render: (r) => r.workspace.name };
const status = { key: "state", header: "Status", render: (r) => <StatusBadge status={r.state} /> };

export default async function Page() {
  const { user } = await requireClient();
  const [waiting, all] = await Promise.all([
    listOwnWaiting({ user }, 100),
    listOwnRequests({ user }, { limit: 100 }),
  ]);
  return (
    <>
      <PageHeader
        title="Document requests"
        description="Documents your professionals have asked you for. PDF, images, Word, Excel, CSV or TXT, up to 25 MB."
      />
      <div className="space-y-6">
        <ListCard
          title="Waiting for you"
          rows={waiting}
          columns={[
            title,
            from,
            { key: "dueAt", header: "Due", render: (r) => fmtDate(r.dueAt) || "No date" },
            status,
            {
              key: "act",
              header: "",
              render: (r) => (
                <UploadButton
                  label={r.state === "REJECTED" ? "Replace" : "Upload"}
                  start={`/api/portal/document-requests/${r.id}/upload`}
                  thenEndpoint={`/api/portal/document-requests/${r.id}/fulfil`}
                  queueLabel={r.title}
                />
              ),
            },
          ]}
          empty={{ icon: CircleCheck, title: "Nothing to upload", text: "You are all caught up." }}
        />
        <ListCard
          title="Sent"
          rows={all.items.filter((r) => !waitsForClient(r.state))}
          columns={[
            title,
            from,
            { key: "sent", header: "Sent", render: (r) => fmtDate(r.fulfilledAt) },
            status,
          ]}
          empty={{
            icon: FileQuestion,
            title: "Nothing sent yet",
            text: "Documents you send appear here with their approval status.",
          }}
        />
      </div>
    </>
  );
}

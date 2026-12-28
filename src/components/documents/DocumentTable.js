import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { DownloadButton } from "@/components/dashboard/DownloadButton";
import { ListCard } from "@/components/dashboard/ListCard";
import { ReviewBadge } from "@/components/dashboard/StatusBadge";
import { categoryLabel } from "@/lib/documents";
import { fmtBytes, fmtDate } from "@/lib/format";

/** The practice's list of documents. `names` (client id -> name) adds a client column. */
export function DocumentTable({ rows, names, workspaceId, title, description, action, empty }) {
  return (
    <ListCard
      title={title}
      description={description}
      action={action}
      rows={rows}
      empty={empty}
      columns={[
        {
          key: "name",
          header: "Document",
          render: (r) => (
            <>
              <Link
                href={`/pro/documents/${r.id}`}
                className="font-medium break-all text-royal-700 hover:underline"
              >
                {r.name}
              </Link>
              <span className="block text-xs text-ink-500">
                {[r.folder, r.versions[0] && fmtBytes(r.versions[0].sizeBytes)].filter(Boolean).join(" · ")}
              </span>
            </>
          ),
        },
        names && {
          key: "client",
          header: "Client",
          render: (r) => (r.clientRecordId ? (names[r.clientRecordId] ?? "Client") : "Practice files"),
        },
        { key: "category", header: "Category", render: (r) => categoryLabel(r.category) },
        {
          key: "status",
          header: "Status",
          render: (r) => (
            <span className="inline-flex flex-wrap justify-end gap-1 md:justify-start">
              <ReviewBadge status={r.reviewStatus} />
              {r.sharedWithClient && <Badge tone="info">Shared</Badge>}
              {r.reviewStatus === "NOT_REQUIRED" && !r.sharedWithClient && <Badge>Private</Badge>}
            </span>
          ),
        },
        { key: "updatedAt", header: "Updated", render: (r) => fmtDate(r.updatedAt) },
        {
          key: "act",
          header: "",
          render: (r) => (
            <DownloadButton endpoint={`/api/documents/${r.id}/download`} workspaceId={workspaceId} />
          ),
        },
      ].filter(Boolean)}
    />
  );
}

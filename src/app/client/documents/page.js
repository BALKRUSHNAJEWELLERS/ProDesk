import Link from "next/link";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/Extras";
import { ListCard } from "@/components/dashboard/ListCard";
import { DownloadButton } from "@/components/dashboard/DownloadButton";
import { ReviewBadge } from "@/components/dashboard/StatusBadge";
import { requireClient } from "@/server/page-session";
import { listSharedDocuments } from "@/server/modules/portal-documents";
import { categoryLabel } from "@/lib/documents";
import { fmtBytes, fmtDate } from "@/lib/format";

export const metadata = { title: "Documents" };

export default async function Page() {
  const { user } = await requireClient();
  const { items } = await listSharedDocuments({ user }, { limit: 100 });
  return (
    <>
      <PageHeader
        title="Documents"
        description="Files you sent and files your professionals shared with you. Links work for 60 seconds and every access is logged."
      />
      <ListCard
        title="Your documents"
        rows={items}
        columns={[
          {
            key: "name",
            header: "Document",
            render: (r) => (
              <>
                <Link
                  href={`/client/documents/${r.id}`}
                  className="font-medium break-all text-royal-700 hover:underline"
                >
                  {r.name}
                </Link>
                <span className="block text-xs text-ink-500">
                  {categoryLabel(r.category)}
                  {r.versions[0] && ` · ${fmtBytes(r.versions[0].file.sizeBytes)}`}
                </span>
              </>
            ),
          },
          { key: "with", header: "Practice", render: (r) => r.workspace.name },
          {
            key: "status",
            header: "Status",
            render: (r) =>
              r.reviewStatus === "NOT_REQUIRED" ? (
                "Shared with you"
              ) : (
                <ReviewBadge client status={r.reviewStatus} />
              ),
          },
          { key: "updatedAt", header: "Updated", render: (r) => fmtDate(r.updatedAt) },
          {
            key: "dl",
            header: "",
            render: (r) => <DownloadButton endpoint={`/api/portal/documents/${r.id}/download`} />,
          },
        ]}
        empty={{
          icon: FileText,
          title: "No documents yet",
          text: "You send a document when one of your professionals asks you for it. Their requests appear under Document requests.",
          action: (
            <Button variant="secondary" href="/client/document-requests">
              Go to document requests
            </Button>
          ),
        }}
      />
    </>
  );
}

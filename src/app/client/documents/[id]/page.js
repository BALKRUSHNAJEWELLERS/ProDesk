import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ReviewBadge } from "@/components/dashboard/StatusBadge";
import { UploadButton } from "@/components/dashboard/UploadButton";
import { Comments } from "@/components/documents/Comments";
import { FilePreview } from "@/components/documents/FilePreview";
import { requireClient } from "@/server/page-session";
import { getSharedDocument } from "@/server/modules/portal-documents";
import { categoryLabel } from "@/lib/documents";
import { fmtBytes, fmtDateTime } from "@/lib/format";

export const metadata = { title: "Document" };

export default async function Page({ params }) {
  const [{ user }, { id }] = await Promise.all([requireClient(), params]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const doc = await getSharedDocument({ user }, id).catch((e) => {
    if (e.status === 404) notFound(); // also for documents that are not shared with this client
    throw e;
  });
  const [latest] = doc.versions;
  return (
    <>
      <PageHeader
        title={<span className="break-all">{doc.name}</span>}
        description={`${doc.workspace.name} · ${categoryLabel(doc.category)}`}
        actions={
          <>
            <ReviewBadge client status={doc.reviewStatus} />
            <Button href="/client/documents" variant="secondary" size="sm">
              All documents
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          {doc.reviewStatus === "REJECTED" && (
            <Card className="border-danger">
              <CardHeader title="This document needs to be replaced" />
              <CardBody className="space-y-3 text-sm">
                <p className="break-words whitespace-pre-line text-ink-900">{doc.reviewNote}</p>
                {doc.replaceRequestId && <ReplaceButton requestId={doc.replaceRequestId} />}
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader
              title="File"
              description={`${latest.file.filename} · ${fmtBytes(latest.file.sizeBytes)}`}
            />
            <CardBody>
              <FilePreview
                key={latest.version}
                endpoint={`/api/portal/documents/${id}/download`}
                mimeType={latest.file.mimeType}
                filename={latest.file.filename}
              />
            </CardBody>
          </Card>
          <Comments
            items={doc.comments}
            description={`Between you and ${doc.workspace.name}`}
            endpoint={`/api/portal/documents/${id}/comments`}
            submitLabel="Send"
            fields={[{ name: "body", label: "Comment", type: "textarea", required: true }]}
          />
        </div>
        <Card className="self-start">
          <CardHeader title="Versions" description="The latest version is the one in use." />
          <ul className="divide-y divide-ink-100 text-sm">
            {doc.versions.map((v) => (
              <li key={v.version} className="px-5 py-3">
                <span className="font-medium">Version {v.version}</span>
                <span className="block text-xs break-all text-ink-500">{v.file.filename}</span>
                <span className="block text-xs text-ink-500">
                  {v.byYou ? "You" : doc.workspace.name}, {fmtDateTime(v.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

function ReplaceButton({ requestId }) {
  return (
    <UploadButton
      label="Upload a replacement"
      start={`/api/portal/document-requests/${requestId}/upload`}
      thenEndpoint={`/api/portal/document-requests/${requestId}/fulfil`}
      queueLabel="Replacement"
    />
  );
}

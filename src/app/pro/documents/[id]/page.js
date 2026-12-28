import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { Disclosure } from "@/components/dashboard/Disclosure";
import { DownloadButton } from "@/components/dashboard/DownloadButton";
import { ReviewBadge } from "@/components/dashboard/StatusBadge";
import { UploadButton } from "@/components/dashboard/UploadButton";
import { Comments } from "@/components/documents/Comments";
import { FilePreview } from "@/components/documents/FilePreview";
import { requirePro } from "@/server/page-session";
import { can } from "@/server/policy";
import { getClient } from "@/server/modules/clients";
import { userNames } from "@/server/modules/common";
import { documentHistory, folderContents, getDocument, listComments } from "@/server/modules/documents";
import { DOCUMENT_CATEGORIES, categoryLabel } from "@/lib/documents";
import { fmtBytes, fmtDateTime } from "@/lib/format";

export const metadata = { title: "Document" };

export default async function Page({ params }) {
  const [ctx, { id }] = await Promise.all([requirePro(), params]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const doc = await getDocument(ctx, id).catch((e) => {
    if (e.status === 404) notFound(); // also for documents of another practice
    throw e;
  });
  const [client, comments, history, inside, names] = await Promise.all([
    doc.clientRecordId ? getClient(ctx, doc.clientRecordId) : null,
    listComments(ctx, id),
    documentHistory(ctx, id),
    folderContents(ctx, doc.clientRecordId),
    userNames([doc.reviewedById, ...doc.versions.map((v) => v.createdById)]),
  ]);
  const ws = ctx.workspaceId;
  const canWrite = can(ctx.role, "documents:write");
  const canShare = can(ctx.role, "documents:share") && client;
  const latest = doc.versions[0];
  const back = client ? `/pro/clients/${client.id}?tab=documents` : "/pro/documents?view=practice";
  return (
    <>
      <PageHeader
        title={<span className="break-all">{doc.name}</span>}
        description={[client?.displayName ?? "Practice files", categoryLabel(doc.category), doc.folder]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            <ReviewBadge status={doc.reviewStatus} />
            <Button href={back} variant="secondary" size="sm">
              {client ? "Client folder" : "Practice files"}
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader
              title={`Version ${latest.version}`}
              description={`${latest.filename} · ${fmtBytes(latest.sizeBytes)}`}
            />
            <CardBody>
              <FilePreview
                key={latest.version}
                endpoint={`/api/documents/${id}/download`}
                version={latest.version}
                mimeType={latest.mimeType}
                filename={latest.filename}
                workspaceId={ws}
              />
            </CardBody>
          </Card>
          <Comments
            team
            items={comments}
            endpoint={`/api/documents/${id}/comments`}
            workspaceId={ws}
            fields={
              canWrite && [
                { name: "body", label: "Comment", type: "textarea", required: true },
                ...(canShare && doc.sharedWithClient
                  ? [{ name: "clientVisible", label: "The client can see this", type: "checkbox" }]
                  : []),
              ]
            }
          />
          <History items={history} />
        </div>
        <div className="space-y-6">
          {doc.reviewStatus !== "NOT_REQUIRED" && (
            <Card>
              <CardHeader title="Review" />
              <CardBody className="space-y-4">
                {doc.reviewedAt ? (
                  <p className="text-sm text-ink-700">
                    {doc.reviewStatus === "APPROVED" ? "Approved" : "Rejected"} by{" "}
                    {names[doc.reviewedById] ?? "a former user"}, {fmtDateTime(doc.reviewedAt)}
                    {doc.reviewNote && (
                      <span className="mt-1 block break-words text-ink-900">“{doc.reviewNote}”</span>
                    )}
                  </p>
                ) : (
                  <p className="text-sm text-ink-500">Check version {latest.version}, then decide.</p>
                )}
                {canWrite && doc.reviewStatus !== "APPROVED" && (
                  <ApiButton
                    endpoint={`/api/documents/${id}/review`}
                    method="POST"
                    body={{ decision: "APPROVE", version: latest.version }}
                    label="Approve"
                    variant="primary"
                    size="md"
                    workspaceId={ws}
                  />
                )}
                {canWrite && doc.reviewStatus !== "REJECTED" && (
                  <Disclosure label="Reject and ask for a replacement">
                    <ApiForm
                      endpoint={`/api/documents/${id}/review`}
                      workspaceId={ws}
                      submitLabel="Reject"
                      successMessage="Rejected"
                      extra={{ decision: "REJECT", version: latest.version }}
                      fields={[
                        {
                          name: "note",
                          label: "What is wrong?",
                          type: "textarea",
                          required: true,
                          hint: client?.clientUserId
                            ? "The client sees this and can upload a new file."
                            : "This client has no online account. Upload the new file here as a new version.",
                        },
                      ]}
                    />
                  </Disclosure>
                )}
              </CardBody>
            </Card>
          )}
          {canWrite && (
            <Card>
              <CardHeader title="Details" />
              <CardBody>
                <ApiForm
                  key={String(doc.updatedAt)}
                  endpoint={`/api/documents/${id}`}
                  method="PATCH"
                  workspaceId={ws}
                  fields={[
                    { name: "name", label: "Name", required: true, value: doc.name, wide: true },
                    {
                      name: "category",
                      label: "Category",
                      type: "select",
                      required: true,
                      value: doc.category,
                      options: DOCUMENT_CATEGORIES,
                    },
                    {
                      name: "folder",
                      label: "Folder",
                      value: doc.folder,
                      nullable: true,
                      suggestions: inside.folders.map((f) => f.name),
                    },
                    ...(canShare
                      ? [
                          {
                            name: "sharedWithClient",
                            label: "Shared with the client",
                            type: "checkbox",
                            value: doc.sharedWithClient,
                            wide: true,
                          },
                        ]
                      : []),
                  ]}
                />
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader
              title="Versions"
              action={
                canWrite && (
                  <UploadButton
                    label="New version"
                    thenEndpoint={`/api/documents/${id}/versions`}
                    workspaceId={ws}
                  />
                )
              }
            />
            <ul className="divide-y divide-ink-100 text-sm">
              {doc.versions.map((v) => (
                <li key={v.version} className="flex items-start justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="font-medium">Version {v.version}</span>
                    <span className="block text-xs break-all text-ink-500">
                      {v.filename} · {fmtBytes(v.sizeBytes)}
                    </span>
                    <span className="block text-xs text-ink-500">
                      {names[v.createdById] ?? "Former user"}, {fmtDateTime(v.createdAt)}
                    </span>
                  </span>
                  <DownloadButton
                    endpoint={`/api/documents/${id}/download?version=${v.version}`}
                    workspaceId={ws}
                  />
                </li>
              ))}
            </ul>
          </Card>
          {can(ctx.role, "documents:delete") && (
            <ApiButton
              endpoint={`/api/documents/${id}`}
              method="DELETE"
              label="Delete document"
              confirm="Delete this document? Your team and the client lose access to every version."
              redirectTo={back}
              workspaceId={ws}
            />
          )}
        </div>
      </div>
    </>
  );
}

function History({ items }) {
  return (
    <Card>
      <CardHeader title="History" />
      <ol
        className="max-h-96 divide-y divide-ink-100 overflow-y-auto text-sm"
        tabIndex={0}
        aria-label="History"
      >
        {items.map((e) => (
          <li key={e.id} className="px-5 py-3">
            <span className="break-words text-ink-900">{e.summary}</span>
            <span className="block text-xs text-ink-500">
              {e.by}, {fmtDateTime(e.at)}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

import { FileText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DocumentFilters } from "@/components/documents/DocumentFilters";
import { DocumentTable } from "@/components/documents/DocumentTable";
import { DocumentUploadForm } from "@/components/documents/DocumentUploadForm";
import { RequestDocumentsForm } from "@/components/documents/RequestDocumentsForm";
import { RequestTable } from "@/components/documents/RequestTable";
import { filterQuery, readFilters } from "@/app/pro/documents/filters";
import { folderContents, listDocuments } from "@/server/modules/documents";
import { listRequests, missingCategories } from "@/server/modules/document-requests";
import { can } from "@/server/policy";
import { waitsForClient } from "@/lib/documents";

/** One client's folder: their documents, what is still missing, and what was asked for. */
export async function DocumentsTab({ ctx, client, sp }) {
  const { filter, cursor, active } = readFilters(sp);
  const [docs, inside, requests, missing] = await Promise.all([
    listDocuments(ctx, { ...filter, clientRecordId: client.id }, { limit: 50, cursor }),
    folderContents(ctx, client.id),
    listRequests(ctx, { clientRecordId: client.id }, { limit: 100 }),
    missingCategories(ctx, client.id),
  ]);
  const ws = ctx.workspaceId;
  const canWrite = can(ctx.role, "documents:write");
  const canRequest = can(ctx.role, "docrequests:write");
  const waiting = requests.items.filter((r) => waitsForClient(r.state));
  const others = requests.items.filter((r) => !waitsForClient(r.state));
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        <div>
          <DocumentFilters
            values={filter}
            keep={{ tab: "documents" }}
            counts={inside.categories}
            folders={inside.folders}
            active={active}
            clearHref={`/pro/clients/${client.id}?tab=documents`}
          />
          <DocumentTable
            title="Documents"
            rows={docs.items}
            workspaceId={ws}
            empty={{
              icon: FileText,
              title: active ? "No documents found" : "No documents yet",
              text: active ? "Try a different search." : "Uploaded and received files appear here.",
            }}
          />
          {docs.nextCursor && (
            <Button
              href={filterQuery(filter, { tab: "documents", cursor: docs.nextCursor })}
              variant="secondary"
              size="sm"
              className="mt-4"
            >
              Older documents
            </Button>
          )}
        </div>
        <RequestTable
          title="Document requests"
          rows={[...waiting, ...others]}
          workspaceId={ws}
          canWrite={canWrite}
          canRequest={canRequest}
        />
      </div>
      <div className="space-y-6">
        {canWrite && (
          <Card>
            <CardHeader title="Upload documents" />
            <CardBody>
              <DocumentUploadForm
                workspaceId={ws}
                clientRecordId={client.id}
                folders={inside.folders.map((f) => f.name)}
                canShare={can(ctx.role, "documents:share")}
              />
            </CardBody>
          </Card>
        )}
        {canRequest && (
          <Card>
            <CardHeader
              title="Request documents"
              description={
                client.clientUserId
                  ? "The client is notified and can upload online."
                  : "This client has no online account. Track the request here and upload the file yourself."
              }
            />
            <CardBody>
              <RequestDocumentsForm workspaceId={ws} clientRecordId={client.id} missing={missing} />
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}

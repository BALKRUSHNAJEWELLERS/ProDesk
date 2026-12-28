import Link from "next/link";
import { FileCheck2, FileText, Folder } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { LinkTabs } from "@/components/dashboard/LinkTabs";
import { DocumentFilters } from "@/components/documents/DocumentFilters";
import { DocumentTable } from "@/components/documents/DocumentTable";
import { DocumentUploadForm } from "@/components/documents/DocumentUploadForm";
import { RequestDocumentsForm } from "@/components/documents/RequestDocumentsForm";
import { RequestTable } from "@/components/documents/RequestTable";
import { requirePro } from "@/server/page-session";
import { can } from "@/server/policy";
import { documentFolders, folderContents, listDocuments } from "@/server/modules/documents";
import { listWaiting } from "@/server/modules/document-requests";
import { clientOptions } from "@/server/modules/clients";
import { filterQuery, readFilters } from "./filters";

export const metadata = { title: "Documents" };

const VIEWS = ["folders", "review", "requests", "all", "practice"];
const PAGE = 50;
const FOLDERS = 60; // on one page

export default async function Page({ searchParams }) {
  const [ctx, sp] = await Promise.all([requirePro(), searchParams]);
  const view = VIEWS.includes(sp.view) ? sp.view : "folders";
  const restricted = ctx.membership.restrictToAssigned;
  const [folders, clients] = await Promise.all([documentFolders(ctx), clientOptions(ctx)]);
  const sum = (key) => folders.reduce((n, f) => n + f[key], 0);
  const props = {
    ctx,
    sp,
    folders,
    clients,
    // Folder names include archived clients, whose documents stay available
    names: Object.fromEntries([...clients, ...folders.map((f) => [f.id, f.name])]),
  };
  const View = { folders: Folders, review: Review, requests: Requests, all: Search, practice: Search }[view];
  return (
    <>
      <PageHeader
        title="Documents"
        description="Files are private. Links work for 60 seconds and every download or preview is logged."
      />
      <LinkTabs
        label="Document sections"
        active={view}
        items={[
          { id: "folders", label: "Client folders", href: "/pro/documents" },
          { id: "review", label: "To review", href: "/pro/documents?view=review", count: sum("pending") },
          {
            id: "requests",
            label: "Waiting for clients",
            href: "/pro/documents?view=requests",
            count: sum("waiting"),
          },
          { id: "all", label: "All documents", href: "/pro/documents?view=all" },
          !restricted && { id: "practice", label: "Practice files", href: "/pro/documents?view=practice" },
        ].filter(Boolean)}
      />
      <View {...props} practice={view === "practice"} />
    </>
  );
}

/** Main content with a form beside it on wide screens, below it on phones. */
function WithSide({ children, title, side }) {
  if (!side) return children;
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0">{children}</div>
      <Card className="self-start">
        <CardHeader title={title} />
        <CardBody>{side}</CardBody>
      </Card>
    </div>
  );
}

function Upload({ ctx, clients }) {
  if (!can(ctx.role, "documents:write")) return null;
  return (
    <DocumentUploadForm
      workspaceId={ctx.workspaceId}
      clients={clients}
      allowInternal={!ctx.membership.restrictToAssigned}
      canShare={can(ctx.role, "documents:share")}
    />
  );
}

function Folders({ ctx, folders, clients, sp }) {
  const all = folders.filter((f) => f.id);
  const q = typeof sp.client === "string" ? sp.client.trim().slice(0, 100) : "";
  const found = q ? all.filter((f) => f.name.toLowerCase().includes(q.toLowerCase())) : all;
  const pages = Math.max(1, Math.ceil(found.length / FOLDERS));
  const page = Math.min(Math.max(parseInt(sp.page, 10) || 1, 1), pages);
  const list = found.slice((page - 1) * FOLDERS, page * FOLDERS);
  const to = (n) => `/pro/documents?${new URLSearchParams({ ...(q && { client: q }), page: n })}`;
  return (
    <WithSide title="Upload documents" side={Upload({ ctx, clients })}>
      {all.length > FOLDERS && (
        <form className="mb-4 flex gap-3" role="search">
          <Input
            name="client"
            type="search"
            defaultValue={q}
            aria-label="Client name"
            placeholder="Client name"
          />
          <Button type="submit" variant="secondary">
            Find
          </Button>
        </form>
      )}
      {list.length ? (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {list.map((f) => (
            <li key={f.id}>
              <Link
                href={`/pro/clients/${f.id}?tab=documents`}
                className="flex h-full items-start gap-3 rounded-card border border-ink-200 bg-white p-4 shadow-card hover:border-royal-600"
              >
                <Folder className="mt-0.5 size-5 shrink-0 text-royal-600" aria-hidden />
                <span className="min-w-0 text-sm">
                  <span className="block font-medium break-words text-ink-900">{f.name}</span>
                  <span className="text-ink-500">
                    {f.documents} {f.documents === 1 ? "document" : "documents"}
                  </span>
                  {f.pending > 0 && <span className="block text-warn">{f.pending} to review</span>}
                  {f.waiting > 0 && <span className="block text-ink-500">{f.waiting} awaited</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <EmptyState
            icon={Folder}
            title={q ? "No folder found" : "No client folders yet"}
            text={
              q
                ? "Try another part of the name."
                : "A client's folder appears with their first document or document request."
            }
          />
        </Card>
      )}
      {pages > 1 && (
        <nav className="mt-4 flex items-center gap-3 text-sm text-ink-500" aria-label="Pages">
          {page > 1 && (
            <Button href={to(page - 1)} variant="secondary" size="sm">
              Previous
            </Button>
          )}
          <span>
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Button href={to(page + 1)} variant="secondary" size="sm">
              Next
            </Button>
          )}
        </nav>
      )}
    </WithSide>
  );
}

async function Review({ ctx, names, sp }) {
  const { cursor } = readFilters(sp);
  const docs = await listDocuments(ctx, { reviewStatus: "PENDING" }, { limit: PAGE, cursor });
  return (
    <>
      <DocumentTable
        title="Waiting for your review"
        rows={docs.items}
        names={names}
        workspaceId={ctx.workspaceId}
        empty={{
          icon: FileCheck2,
          title: "Nothing to review",
          text: "Documents that clients send appear here.",
        }}
      />
      <More next={docs.nextCursor} filter={{}} view="review" />
    </>
  );
}

async function Requests({ ctx, names, clients }) {
  const rows = await listWaiting(ctx, { take: 200 });
  const canRequest = can(ctx.role, "docrequests:write");
  return (
    <WithSide
      title="Request documents"
      side={canRequest && <RequestDocumentsForm workspaceId={ctx.workspaceId} clients={clients} />}
    >
      <RequestTable
        title="Waiting for clients"
        rows={rows}
        names={names}
        workspaceId={ctx.workspaceId}
        canWrite={can(ctx.role, "documents:write")}
        canRequest={canRequest}
      />
    </WithSide>
  );
}

async function Search({ ctx, names, sp, practice }) {
  const { filter, cursor, active } = readFilters(sp);
  const view = practice ? "practice" : "all";
  const [docs, inside] = await Promise.all([
    listDocuments(ctx, { ...filter, ...(practice && { clientRecordId: "none" }) }, { limit: PAGE, cursor }),
    practice ? folderContents(ctx, null) : null,
  ]);
  const table = (
    <>
      <DocumentFilters
        values={filter}
        keep={{ view }}
        counts={inside?.categories}
        folders={inside?.folders}
        active={active}
        clearHref={`/pro/documents?view=${view}`}
      />
      <DocumentTable
        title={practice ? "Practice files" : "All documents"}
        description={practice ? "Your own files, not linked to a client." : undefined}
        rows={docs.items}
        names={practice ? undefined : names}
        workspaceId={ctx.workspaceId}
        empty={{
          icon: FileText,
          title: active ? "No documents found" : "No documents yet",
          text: active ? "Try a different search." : "Uploaded files appear here.",
        }}
      />
      <More next={docs.nextCursor} filter={filter} view={view} />
    </>
  );
  if (!practice) return table;
  return (
    <WithSide
      title="Upload documents"
      side={
        can(ctx.role, "documents:write") && (
          <DocumentUploadForm workspaceId={ctx.workspaceId} folders={inside.folders.map((f) => f.name)} />
        )
      }
    >
      {table}
    </WithSide>
  );
}

function More({ next, filter, view }) {
  if (!next) return null;
  return (
    <div className="mt-4">
      <Button href={filterQuery(filter, { view, cursor: next })} variant="secondary" size="sm">
        Older documents
      </Button>
    </div>
  );
}

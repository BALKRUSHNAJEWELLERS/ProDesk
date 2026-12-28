import { authed } from "@/server/guards";
import { pageParams } from "@/server/api";
import { listSharedDocuments } from "@/server/modules/portal-documents";

// Client portal: only documents a professional explicitly shared with this account
export const GET = authed(async ({ actor, request }) =>
  Response.json(await listSharedDocuments(actor, pageParams(request))),
);

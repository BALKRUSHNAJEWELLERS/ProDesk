import { inWorkspace } from "@/server/guards";
import { pageParams, parseJson, parseQuery } from "@/server/api";
import {
  createRequest,
  listRequests,
  requestCreate,
  requestFilter,
} from "@/server/modules/document-requests";

export const GET = inWorkspace("documents:read", async ({ ctx, request }) =>
  Response.json(await listRequests(ctx, parseQuery(request, requestFilter), pageParams(request))),
);
export const POST = inWorkspace("docrequests:write", async ({ ctx, request }) =>
  Response.json(
    { request: await createRequest(ctx, await parseJson(request, requestCreate)) },
    { status: 201 },
  ),
);

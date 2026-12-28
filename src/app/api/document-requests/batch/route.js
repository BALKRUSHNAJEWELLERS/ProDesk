import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { createRequests, requestBatch } from "@/server/modules/document-requests";

// Ask one client for several documents at once; the client gets a single message
export const POST = inWorkspace("docrequests:write", async ({ ctx, request }) =>
  Response.json(
    { items: await createRequests(ctx, await parseJson(request, requestBatch)) },
    { status: 201 },
  ),
);

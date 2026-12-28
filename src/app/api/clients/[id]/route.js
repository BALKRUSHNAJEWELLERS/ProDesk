import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { archiveClient, clientPatch, getClient, updateClient } from "@/server/modules/clients";

const id = (p) => z.uuid().parse(p.id);
export const GET = inWorkspace("clients:read", async ({ ctx, params }) =>
  Response.json({ client: await getClient(ctx, id(params)) }),
);
export const PATCH = inWorkspace("clients:write", async ({ ctx, request, params }) =>
  Response.json({ client: await updateClient(ctx, id(params), await parseJson(request, clientPatch)) }),
);
// "Delete" archives: history, documents and tasks are preserved
export const DELETE = inWorkspace("clients:delete", async ({ ctx, params }) => {
  await archiveClient(ctx, id(params));
  return new Response(null, { status: 204 });
});

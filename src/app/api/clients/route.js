import { inWorkspace } from "@/server/guards";
import { pageParams, parseJson, parseQuery } from "@/server/api";
import { clientCreate, clientFilter, createClient, listClients } from "@/server/modules/clients";

export const GET = inWorkspace("clients:read", async ({ ctx, request }) =>
  Response.json(await listClients(ctx, parseQuery(request, clientFilter), pageParams(request))),
);
export const POST = inWorkspace("clients:write", async ({ ctx, request }) =>
  Response.json({ client: await createClient(ctx, await parseJson(request, clientCreate)) }, { status: 201 }),
);

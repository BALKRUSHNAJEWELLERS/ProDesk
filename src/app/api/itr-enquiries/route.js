import { route, clientIp, pageParams, parseJson, parseQuery } from "@/server/api";
import { inWorkspace } from "@/server/guards";
import { createEnquiry, itrCreate, itrFilter, listWorkspaceEnquiries } from "@/server/modules/itr";

// PUBLIC: ITR enquiry form (rate limited by IP)
export const POST = route(async ({ request }) =>
  Response.json(await createEnquiry(await parseJson(request, itrCreate), { ip: clientIp(request) }), {
    status: 201,
  }),
);

// WORKSPACE: enquiries routed to my practice
export const GET = inWorkspace("itr:read", async ({ ctx, request }) =>
  Response.json(await listWorkspaceEnquiries(ctx, parseQuery(request, itrFilter), pageParams(request))),
);

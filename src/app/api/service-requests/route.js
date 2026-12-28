import { authed } from "@/server/guards";
import { pageParams, parseJson } from "@/server/api";
import { createRequest, listOwnRequests, requestCreate } from "@/server/modules/service-requests";

export const GET = authed(async ({ actor, request }) =>
  Response.json(await listOwnRequests(actor, pageParams(request))),
);
export const POST = authed(async ({ actor, request }) => {
  const r = await createRequest(actor, await parseJson(request, requestCreate));
  return Response.json({ request: { id: r.id, status: r.status } }, { status: 201 });
});

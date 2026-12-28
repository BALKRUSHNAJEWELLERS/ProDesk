import { authed } from "@/server/guards";
import { pageParams, parseJson, parseQuery } from "@/server/api";
import {
  consultationCreate,
  createConsultation,
  listOwnConsultations,
  statusFilter,
} from "@/server/modules/consultations";

// Client side: my requests
export const GET = authed(async ({ actor, request }) =>
  Response.json(await listOwnConsultations(actor, parseQuery(request, statusFilter), pageParams(request))),
);
export const POST = authed(async ({ actor, request }) =>
  Response.json(
    {
      items: (await createConsultation(actor, await parseJson(request, consultationCreate))).map((c) => ({
        id: c.id,
        status: c.status,
      })),
    },
    { status: 201 },
  ),
);

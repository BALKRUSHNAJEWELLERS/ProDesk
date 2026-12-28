import { inWorkspace } from "@/server/guards";
import { pageParams, parseJson, parseQuery } from "@/server/api";
import {
  appointmentCreate,
  appointmentFilter,
  createAppointment,
  listAppointments,
} from "@/server/modules/appointments";

export const GET = inWorkspace("appointments:read", async ({ ctx, request }) =>
  Response.json(await listAppointments(ctx, parseQuery(request, appointmentFilter), pageParams(request))),
);
export const POST = inWorkspace("appointments:write", async ({ ctx, request }) =>
  Response.json(
    { appointment: await createAppointment(ctx, await parseJson(request, appointmentCreate)) },
    { status: 201 },
  ),
);

import { z } from "zod";
import { authed } from "@/server/guards";
import { parseQuery } from "@/server/api";
import { ownAppointmentSlots } from "@/server/modules/appointments";
import { slotsQuery } from "@/server/modules/availability";

export const GET = authed(async ({ actor, request, params }) =>
  Response.json(
    await ownAppointmentSlots(actor, z.uuid().parse(params.id), parseQuery(request, slotsQuery)),
    { headers: { "Cache-Control": "no-store" } },
  ),
);

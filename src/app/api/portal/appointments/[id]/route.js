import { z } from "zod";
import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { actOnOwnAppointment, clientAppointmentAction } from "@/server/modules/appointments";

export const PATCH = authed(async ({ actor, request, params }) =>
  Response.json({
    appointment: await actOnOwnAppointment(
      actor,
      z.uuid().parse(params.id),
      await parseJson(request, clientAppointmentAction),
    ),
  }),
);

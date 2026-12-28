import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { appointmentPatch, getAppointment, updateAppointment } from "@/server/modules/appointments";

const id = (p) => z.uuid().parse(p.id);
export const GET = inWorkspace("appointments:read", async ({ ctx, params }) =>
  Response.json({ appointment: await getAppointment(ctx, id(params)) }),
);
export const PATCH = inWorkspace("appointments:write", async ({ ctx, request, params }) =>
  Response.json({
    appointment: await updateAppointment(ctx, id(params), await parseJson(request, appointmentPatch)),
  }),
);

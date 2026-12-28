import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { calendarFile } from "@/server/api";
import { appointmentIcs } from "@/server/modules/appointments";

export const GET = inWorkspace("appointments:read", async ({ ctx, params }) =>
  calendarFile(await appointmentIcs(ctx, z.uuid().parse(params.id))),
);

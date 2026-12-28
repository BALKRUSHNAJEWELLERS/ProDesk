import { z } from "zod";
import { authed } from "@/server/guards";
import { calendarFile } from "@/server/api";
import { ownAppointmentIcs } from "@/server/modules/appointments";

export const GET = authed(async ({ actor, params }) =>
  calendarFile(await ownAppointmentIcs(actor, z.uuid().parse(params.id))),
);

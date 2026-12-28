import { z } from "zod";
import { authed } from "@/server/guards";
import { pageParams, parseQuery } from "@/server/api";
import { listOwnAppointments } from "@/server/modules/appointments";

const query = z.object({ past: z.enum(["0", "1"]).optional() });
export const GET = authed(async ({ actor, request }) =>
  Response.json(
    await listOwnAppointments(actor, pageParams(request), { past: parseQuery(request, query).past === "1" }),
  ),
);

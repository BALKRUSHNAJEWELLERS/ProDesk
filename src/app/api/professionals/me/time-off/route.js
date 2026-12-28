import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { addTimeOff, listTimeOff, timeOffSchema } from "@/server/modules/availability";

// People without a professional profile get 404 from the module
export const GET = authed(async ({ actor }) => Response.json({ items: await listTimeOff(actor.user.id) }));
export const POST = authed(async ({ actor, request }) =>
  Response.json(await addTimeOff(actor, await parseJson(request, timeOffSchema)), { status: 201 }),
);

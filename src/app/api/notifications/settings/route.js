import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { getSettings, saveSettings, settingsSchema } from "@/server/modules/notifications";

export const GET = authed(async ({ actor }) => Response.json(await getSettings(actor)));
export const PUT = authed(async ({ actor, request }) =>
  Response.json(await saveSettings(actor, await parseJson(request, settingsSchema))),
);

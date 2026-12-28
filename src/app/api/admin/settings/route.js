import { adminOnly } from "@/server/guards";
import { parseJson } from "@/server/api";
import { getSettings, settingsPatch, updateSettings } from "@/server/modules/settings";

export const GET = adminOnly(async () => Response.json({ settings: await getSettings() }));
export const PATCH = adminOnly(async ({ actor, request }) =>
  Response.json({ settings: await updateSettings(actor, await parseJson(request, settingsPatch)) }),
);

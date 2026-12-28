import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { addStarter, starterInput } from "@/server/modules/workflows";

export const POST = inWorkspace("templates:write", async ({ ctx, request }) =>
  Response.json({ template: await addStarter(ctx, await parseJson(request, starterInput)) }, { status: 201 }),
);

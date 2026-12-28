import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { memberPatch, removeMember, updateMember } from "@/server/modules/workspaces";

const id = z.uuid();
export const PATCH = inWorkspace("members:manage", async ({ ctx, request, params }) =>
  Response.json({
    member: await updateMember(ctx, id.parse(params.id), await parseJson(request, memberPatch)),
  }),
);
export const DELETE = inWorkspace("members:manage", async ({ ctx, params }) => {
  await removeMember(ctx, id.parse(params.id));
  return new Response(null, { status: 204 });
});

import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { workspacePatch } from "@/server/modules/workspaces";
import { PERMISSIONS } from "@/server/policy";

export const GET = inWorkspace("clients:read", async ({ ctx }) => {
  const ws = await db().workspace.findUnique({ where: { id: ctx.workspaceId } });
  return Response.json({
    workspace: ws,
    role: ctx.role,
    restrictToAssigned: ctx.membership.restrictToAssigned,
    permissions: [...PERMISSIONS[ctx.role]],
  });
});
export const PATCH = inWorkspace("workspace:manage", async ({ ctx, request }) => {
  const data = await parseJson(request, workspacePatch);
  const ws = await db().workspace.update({ where: { id: ctx.workspaceId }, data });
  await audit({
    action: "workspace.update",
    actorId: ctx.user.id,
    workspaceId: ctx.workspaceId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  return Response.json({ workspace: ws });
});

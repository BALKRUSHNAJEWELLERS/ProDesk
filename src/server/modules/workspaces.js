import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { assertRoom } from "./plan-limits";

export const WORKSPACE_COOKIE = "pd_workspace";
export async function assertMembership(userId, workspaceId) {
  const m = await db().membership.findUnique({ where: { userId_workspaceId: { userId, workspaceId } } });
  if (!m) throw new ForbiddenError("No access to this workspace");
}
/** People work can be assigned to: names only, so any team member may see it. */
export const listAssignees = async (ctx) =>
  (
    await db().membership.findMany({
      where: { workspaceId: ctx.workspaceId },
      select: { userId: true, user: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    })
  ).map((m) => ({ userId: m.userId, name: m.user.name }));

export const workspacePatch = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  type: z.enum(["SOLO", "FIRM"]).optional(),
});
export const memberAdd = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  role: z.enum(["MANAGER", "STAFF", "VIEWER"]).default("STAFF"), // OWNER is not grantable here
  restrictToAssigned: z.boolean().default(false),
});
export const memberPatch = z.object({
  role: z.enum(["OWNER", "MANAGER", "STAFF", "VIEWER"]).optional(),
  restrictToAssigned: z.boolean().optional(),
});

const memberView = (m) => ({
  id: m.id,
  userId: m.userId,
  name: m.user.name,
  email: m.user.email,
  role: m.role,
  restrictToAssigned: m.restrictToAssigned,
  createdAt: m.createdAt,
});

export const listMembers = async (ctx) =>
  (
    await db().membership.findMany({
      where: { workspaceId: ctx.workspaceId },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    })
  ).map(memberView);

export async function addMember(ctx, input) {
  const user = await db().user.findUnique({ where: { email: input.email } });
  // Only verified professionals can join a practice; clients and admins cannot be staff.
  if (!user || user.status !== "ACTIVE" || user.role === "CLIENT" || user.role === "SUPER_ADMIN") {
    throw new ValidationError([
      {
        path: "email",
        message: "No active professional account with this email. Ask them to register and verify first.",
      },
    ]);
  }
  const exists = await db().membership.findUnique({
    where: { userId_workspaceId: { userId: user.id, workspaceId: ctx.workspaceId } },
  });
  if (exists) throw new ValidationError([{ path: "email", message: "Already a member" }]);
  const m = await db().$transaction(async (tx) => {
    await assertRoom(tx, ctx.workspaceId, "members");
    return tx.membership.create({
      data: {
        userId: user.id,
        workspaceId: ctx.workspaceId,
        role: input.role,
        restrictToAssigned: input.restrictToAssigned,
      },
      include: { user: { select: { name: true, email: true } } },
    });
  });
  await audit({
    action: "workspace.member_add",
    actorId: ctx.user.id,
    workspaceId: ctx.workspaceId,
    resource: `membership:${m.id}`,
    meta: { role: input.role },
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  return memberView(m);
}

async function ownerCount(workspaceId) {
  return db().membership.count({ where: { workspaceId, role: "OWNER" } });
}

export async function updateMember(ctx, id, input) {
  const m = await db().membership.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
  if (!m) throw new NotFoundError("Member not found");
  if (
    m.role === "OWNER" &&
    input.role &&
    input.role !== "OWNER" &&
    (await ownerCount(ctx.workspaceId)) <= 1
  ) {
    throw new ValidationError([{ path: "role", message: "A workspace must keep at least one owner" }]);
  }
  const updated = await db().membership.update({
    where: { id },
    data: input,
    include: { user: { select: { name: true, email: true } } },
  });
  await audit({
    action: "workspace.member_update",
    actorId: ctx.user.id,
    workspaceId: ctx.workspaceId,
    resource: `membership:${id}`,
    meta: input,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  return memberView(updated);
}

export async function removeMember(ctx, id) {
  const m = await db().membership.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
  if (!m) throw new NotFoundError("Member not found");
  if (m.role === "OWNER" && (await ownerCount(ctx.workspaceId)) <= 1) {
    throw new ValidationError([{ path: "id", message: "A workspace must keep at least one owner" }]);
  }
  await db().$transaction([
    db().clientAssignment.deleteMany({ where: { workspaceId: ctx.workspaceId, userId: m.userId } }),
    // Their open work goes back to "unassigned" instead of disappearing with them
    db().task.updateMany({
      where: { workspaceId: ctx.workspaceId, assigneeId: m.userId, status: { not: "DONE" } },
      data: { assigneeId: null },
    }),
    db().membership.delete({ where: { id } }),
  ]);
  await audit({
    action: "workspace.member_remove",
    actorId: ctx.user.id,
    workspaceId: ctx.workspaceId,
    resource: `membership:${id}`,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
}

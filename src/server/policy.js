import "server-only";
import { ForbiddenError } from "./errors";
import { audit } from "./audit";

// Workspace permissions by role. Deny by default.
const VIEWER = [
  "clients:read",
  "documents:read",
  "tasks:read",
  "appointments:read",
  "messages:read",
  "services:read",
  "itr:read",
  "activity:read",
  "templates:read",
];
const STAFF = [
  ...VIEWER,
  "clients:write",
  "documents:write",
  "documents:share",
  "docrequests:write",
  "tasks:write",
  "appointments:write",
  "messages:write",
  "itr:write",
];
const MANAGER = [
  ...STAFF,
  "clients:delete",
  "clients:assign",
  "documents:delete",
  "documents:audit",
  "services:write",
  "templates:write",
  "members:read",
];
const OWNER = [...MANAGER, "members:manage", "workspace:manage", "billing:manage"];

export const PERMISSIONS = {
  VIEWER: new Set(VIEWER),
  STAFF: new Set(STAFF),
  MANAGER: new Set(MANAGER),
  OWNER: new Set(OWNER),
};

export const can = (role, permission) => PERMISSIONS[role]?.has(permission) ?? false;

/** Throws ForbiddenError (and records an audit entry) unless the workspace role grants `permission`. */
export async function authorize(ctx, permission) {
  if (can(ctx.role, permission)) return;
  await audit({
    action: "authz.deny",
    outcome: "deny",
    actorId: ctx.user.id,
    workspaceId: ctx.workspaceId,
    resource: permission,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  throw new ForbiddenError();
}

export const isAdmin = (user) => user.role === "SUPER_ADMIN";
export const isProfessional = (user) => user.role !== "CLIENT" && user.role !== "SUPER_ADMIN";

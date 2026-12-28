import "server-only";
import { db } from "./db";

// Models whose rows belong to exactly one workspace. Every query on them is forced through workspaceId.
export const TENANT_MODELS = new Set([
  "WorkspaceService",
  "ClientRecord",
  "ClientAssignment",
  "Document",
  "DocumentRequest",
  "DocumentComment",
  "Task",
  "TaskTemplate",
  "Appointment",
  "Conversation",
  "ActivityLog",
  "ServiceOffer",
  "ClientNote",
  "ClientService",
  "Workflow",
]);

const WHERE_OPS = new Set([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "findUnique",
  "findUniqueOrThrow",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "delete",
  "deleteMany",
]);

/**
 * A Prisma client bound to one workspace. For tenant models it injects `workspaceId` into every
 * filter and every created row, so a forgotten filter in a module cannot leak another tenant's data.
 * `upsert` is forbidden on tenant models (it cannot be scoped safely).
 *
 * Foreign ids supplied by callers (clientRecordId, assigneeId...) must still be validated with the
 * helpers in modules/common.js; scoping protects reads/writes of the row itself, not references.
 */
export function tenantDb(workspaceId) {
  if (!workspaceId) throw new Error("tenantDb requires a workspaceId");
  return db().$extends({
    name: "tenant-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);
          if (operation === "upsert") throw new Error(`upsert is not allowed on tenant model ${model}`);
          if (WHERE_OPS.has(operation)) {
            args = { ...args, where: { ...args.where, workspaceId } };
          } else if (operation === "create") {
            args = { ...args, data: { ...args.data, workspaceId } };
          } else if (operation === "createMany" || operation === "createManyAndReturn") {
            const rows = Array.isArray(args.data) ? args.data : [args.data];
            args = { ...args, data: rows.map((r) => ({ ...r, workspaceId })) };
          }
          return query(args);
        },
      },
    },
  });
}

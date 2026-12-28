import "server-only";
import { db } from "../db";
import { AppError } from "../errors";
import { getSettings } from "./settings";
import { fmtLimit, FREE_PLAN, isCurrent, LIMITS, planLimits } from "@/lib/billing";

const MB = 1024 * 1024;
// An upload link lives for minutes. Uploads that were started and never finished stop counting after an hour.
const UPLOAD_MS = 3600_000;

const COUNT = {
  members: (c, workspaceId) => c.membership.count({ where: { workspaceId } }),
  clients: (c, workspaceId) => c.clientRecord.count({ where: { workspaceId, status: "ACTIVE" } }),
  // Documents only: verification papers and the profile photo are not the practice's storage
  storageMb: async (c, workspaceId) => {
    const { _sum } = await c.storedFile.aggregate({
      where: {
        workspaceId,
        purpose: "document",
        OR: [
          { status: "READY" },
          { status: "PENDING_UPLOAD", createdAt: { gt: new Date(Date.now() - UPLOAD_MS) } },
        ],
      },
      _sum: { sizeBytes: true },
    });
    return (_sum.sizeBytes ?? 0) / MB;
  },
};

/** The plan a practice has right now, with its subscription if there is one. No current subscription: free. */
export async function currentPlan(workspaceId, client = db()) {
  const subscription = await client.subscription.findUnique({
    where: { workspaceId },
    include: { plan: true, scheduledPlan: { select: { id: true, name: true } } },
  });
  const plan = isCurrent(subscription)
    ? subscription.plan
    : await client.plan.findUniqueOrThrow({ where: { id: FREE_PLAN } });
  return { plan, subscription };
}

export async function planUsage(workspaceId, client = db()) {
  const { plan, subscription } = await currentPlan(workspaceId, client);
  const limits = planLimits(plan);
  const usage = {};
  for (const kind of Object.keys(LIMITS))
    usage[kind] = { used: await COUNT[kind](client, workspaceId), limit: limits[kind] };
  return { plan, subscription, usage };
}

/**
 * Throws 403 `plan_limit` if adding `amount` would go over the practice's plan. Call it inside the transaction
 * that adds the thing: checks for one practice wait for each other, so two at once cannot both take the last
 * place. What a practice already has is never removed or locked, also when it moves to a smaller plan.
 */
export async function assertRoom(tx, workspaceId, kind, amount = 1) {
  if (!(await getSettings(tx)).enforcePlanLimits) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"plan:" + workspaceId}, 0))`;
  const { plan } = await currentPlan(workspaceId, tx);
  const limit = planLimits(plan)[kind];
  if (limit == null || (await COUNT[kind](tx, workspaceId)) + amount <= limit) return;
  throw new AppError(
    `This practice has reached the limit of its ${plan.name} plan (${LIMITS[kind].label.toLowerCase()}: ` +
      `${fmtLimit(kind, limit)}). The owner can see the details under Plan and usage.`,
    { status: 403, code: "plan_limit" },
  );
}
export const bytesToMb = (bytes) => bytes / MB;

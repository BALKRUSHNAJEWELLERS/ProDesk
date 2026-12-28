import { adminOnly } from "@/server/guards";
import { parseQuery } from "@/server/api";
import { activityReport, reportQuery, standingReport } from "@/server/modules/reports";

export const GET = adminOnly(async ({ request }) => {
  const [activity, now] = await Promise.all([
    activityReport(parseQuery(request, reportQuery)),
    standingReport(),
  ]);
  return Response.json({ activity, now });
});

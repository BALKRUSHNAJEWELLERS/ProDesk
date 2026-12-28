import { clientIp, parseQuery, route } from "@/server/api";
import { rateLimit } from "@/server/rate-limit";
import { publicSlots, slotsQuery } from "@/server/modules/availability";

export const GET = route(async ({ request, params }) => {
  await rateLimit(`slots:ip:${clientIp(request) ?? "unknown"}`, { limit: 120, windowSeconds: 60 });
  return Response.json(await publicSlots(params.slug, parseQuery(request, slotsQuery)), {
    headers: { "Cache-Control": "no-store" },
  });
});

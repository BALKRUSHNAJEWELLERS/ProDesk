import { route } from "@/server/api";
import { listServices } from "@/server/modules/catalogue";

export const GET = route(async ({ request }) =>
  Response.json(
    { items: await listServices(new URL(request.url).searchParams.get("category") || undefined) },
    { headers: { "Cache-Control": "public, max-age=300" } },
  ),
);

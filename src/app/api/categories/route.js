import { route } from "@/server/api";
import { listCategories } from "@/server/modules/catalogue";

export const GET = route(async () =>
  Response.json({ items: await listCategories() }, { headers: { "Cache-Control": "public, max-age=300" } }),
);

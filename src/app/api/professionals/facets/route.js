import { connection } from "next/server";
import { route } from "@/server/api";
import { getSearchFacets } from "@/server/modules/professionals";

// Public: filter options (cities, languages, ...) derived from currently listed professionals.
export const GET = route(async () => {
  await connection();
  return Response.json(await getSearchFacets(), { headers: { "Cache-Control": "public, max-age=300" } });
});

import { route, parseQuery } from "@/server/api";
import { searchProfessionals, searchSchema } from "@/server/modules/professionals";

// Public directory: only verified, opted-in professionals; public fields only.
export const GET = route(async ({ request }) =>
  Response.json(await searchProfessionals(parseQuery(request, searchSchema)), {
    headers: { "Cache-Control": "public, max-age=60" },
  }),
);

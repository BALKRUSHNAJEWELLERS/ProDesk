import { route } from "@/server/api";
import { getPublicProfessional } from "@/server/modules/professionals";

export const GET = route(async ({ params }) =>
  Response.json(
    { professional: await getPublicProfessional(params.slug) },
    { headers: { "Cache-Control": "public, max-age=60" } },
  ),
);

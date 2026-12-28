import { route } from "@/server/api";
import { getPublicPhotoUrl } from "@/server/modules/professionals";

// Public avatar for a listed professional: 302 to a 2-minute signed URL (bytes stay in private storage).
export const GET = route(async ({ params }) => {
  const url = await getPublicPhotoUrl(params.slug);
  return new Response(null, {
    status: 302,
    headers: { Location: url, "Cache-Control": "public, max-age=60" },
  });
});

import { z } from "zod";
import { adminOnly } from "@/server/guards";
import { linkQuery, parseQuery } from "@/server/api";
import { verificationFile } from "@/server/modules/admin";
import { signedDownload } from "@/server/modules/files";

// Admin viewing a verification document (?preview=1 to show it in place): audited, 60-second signed URL.
export const GET = adminOnly(async ({ actor, request, params }) => {
  const { preview } = parseQuery(request, linkQuery);
  const file = await verificationFile(z.uuid().parse(params.id), z.uuid().parse(params.fileId));
  return Response.json(await signedDownload(file, actor, { preview }));
});

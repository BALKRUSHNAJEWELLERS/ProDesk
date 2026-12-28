import { z } from "zod";
import { adminOnly } from "@/server/guards";
import { parseJson } from "@/server/api";
import { deleteEnquiry, itrAdminPatch, updateEnquiryAsAdmin } from "@/server/modules/itr";

export const PATCH = adminOnly(async ({ actor, request, params }) => {
  await updateEnquiryAsAdmin(actor, z.uuid().parse(params.id), await parseJson(request, itrAdminPatch));
  return Response.json({ ok: true });
});
export const DELETE = adminOnly(async ({ actor, params }) => {
  await deleteEnquiry(actor, z.uuid().parse(params.id));
  return new Response(null, { status: 204 });
});

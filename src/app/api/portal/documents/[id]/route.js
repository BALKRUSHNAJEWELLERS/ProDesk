import { z } from "zod";
import { authed } from "@/server/guards";
import { getSharedDocument } from "@/server/modules/portal-documents";

export const GET = authed(async ({ actor, params }) =>
  Response.json({ document: await getSharedDocument(actor, z.uuid().parse(params.id)) }),
);

import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { documentHistory } from "@/server/modules/documents";

export const GET = inWorkspace("documents:read", async ({ ctx, params }) =>
  Response.json({ items: await documentHistory(ctx, z.uuid().parse(params.id)) }),
);

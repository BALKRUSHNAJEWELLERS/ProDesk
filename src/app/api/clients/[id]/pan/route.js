import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { revealPan } from "@/server/modules/clients";

// POST, not GET: each call is audited, and the answer must never be cached or prefetched
export const POST = inWorkspace("clients:write", async ({ ctx, params }) =>
  Response.json(
    { pan: await revealPan(ctx, z.uuid().parse(params.id)) },
    { headers: { "Cache-Control": "no-store" } },
  ),
);

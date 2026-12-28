import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { unassignClient } from "@/server/modules/clients";

export const DELETE = inWorkspace("clients:assign", async ({ ctx, params }) => {
  await unassignClient(ctx, z.uuid().parse(params.id), z.uuid().parse(params.userId));
  return new Response(null, { status: 204 });
});

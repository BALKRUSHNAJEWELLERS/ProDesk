import { z } from "zod";
import { authed } from "@/server/guards";
import { completeFile } from "@/server/modules/files";

// Step 2: call after the PUT to the upload URL. Verifies size and content type of what was stored.
export const POST = authed(async ({ actor, params }) =>
  Response.json({ file: await completeFile(z.uuid().parse(params.id), actor.user.id, actor) }),
);

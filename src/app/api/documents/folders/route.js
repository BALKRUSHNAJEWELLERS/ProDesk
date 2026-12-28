import { inWorkspace } from "@/server/guards";
import { documentFolders } from "@/server/modules/documents";

export const GET = inWorkspace("documents:read", async ({ ctx }) =>
  Response.json({ items: await documentFolders(ctx) }),
);

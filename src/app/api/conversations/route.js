import { inWorkspace } from "@/server/guards";
import { pageParams, parseJson } from "@/server/api";
import { conversationCreate, listConversations, startConversation } from "@/server/modules/messaging";

export const GET = inWorkspace("messages:read", async ({ ctx, request }) =>
  Response.json(await listConversations(ctx, pageParams(request))),
);
export const POST = inWorkspace("messages:write", async ({ ctx, request }) =>
  Response.json(await startConversation(ctx, await parseJson(request, conversationCreate)), { status: 201 }),
);

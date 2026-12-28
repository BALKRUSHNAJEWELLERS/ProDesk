import { authed } from "@/server/guards";
import { pageParams, parseJson } from "@/server/api";
import { conversationCreate, listOwnConversations, startOwnConversation } from "@/server/modules/messaging";

export const GET = authed(async ({ actor, request }) =>
  Response.json(await listOwnConversations(actor, pageParams(request))),
);
export const POST = authed(async ({ actor, request }) =>
  Response.json(await startOwnConversation(actor, await parseJson(request, conversationCreate)), {
    status: 201,
  }),
);

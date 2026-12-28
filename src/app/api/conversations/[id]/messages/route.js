import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { pageParams, parseJson } from "@/server/api";
import { listMessages, messageCreate, sendMessage } from "@/server/modules/messaging";

const id = (p) => z.uuid().parse(p.id);
export const GET = inWorkspace("messages:read", async ({ ctx, request, params }) =>
  Response.json(await listMessages(ctx, id(params), pageParams(request))),
);
export const POST = inWorkspace("messages:write", async ({ ctx, request, params }) =>
  Response.json(
    { message: await sendMessage(ctx, id(params), await parseJson(request, messageCreate)) },
    { status: 201 },
  ),
);

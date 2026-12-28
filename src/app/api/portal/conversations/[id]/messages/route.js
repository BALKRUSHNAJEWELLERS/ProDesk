import { z } from "zod";
import { authed } from "@/server/guards";
import { pageParams, parseJson } from "@/server/api";
import { listOwnMessages, messageCreate, sendOwnMessage } from "@/server/modules/messaging";

const id = (p) => z.uuid().parse(p.id);
export const GET = authed(async ({ actor, request, params }) =>
  Response.json(await listOwnMessages(actor, id(params), pageParams(request))),
);
export const POST = authed(async ({ actor, request, params }) =>
  Response.json(
    { message: await sendOwnMessage(actor, id(params), await parseJson(request, messageCreate)) },
    { status: 201 },
  ),
);

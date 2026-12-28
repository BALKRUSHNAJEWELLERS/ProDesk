import { z } from "zod";
import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { addClientComment, clientComment } from "@/server/modules/portal-documents";

export const POST = authed(async ({ actor, request, params }) =>
  Response.json(
    {
      comment: await addClientComment(
        actor,
        z.uuid().parse(params.id),
        await parseJson(request, clientComment),
      ),
    },
    { status: 201 },
  ),
);

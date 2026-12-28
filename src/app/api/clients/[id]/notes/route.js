import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { pageParams, parseJson } from "@/server/api";
import { addNote, listNotes, noteCreate } from "@/server/modules/clients";

const id = (p) => z.uuid().parse(p.id);
export const GET = inWorkspace("clients:read", async ({ ctx, request, params }) =>
  Response.json(await listNotes(ctx, id(params), pageParams(request))),
);
export const POST = inWorkspace("clients:write", async ({ ctx, request, params }) =>
  Response.json(
    { note: await addNote(ctx, id(params), await parseJson(request, noteCreate)) },
    { status: 201 },
  ),
);

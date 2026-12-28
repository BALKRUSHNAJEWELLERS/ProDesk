import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { deleteNote, noteInput, updateNote } from "@/server/modules/clients";

const ids = (p) => [z.uuid().parse(p.id), z.uuid().parse(p.noteId)];
export const PATCH = inWorkspace("clients:write", async ({ ctx, request, params }) =>
  Response.json({ note: await updateNote(ctx, ...ids(params), await parseJson(request, noteInput)) }),
);
export const DELETE = inWorkspace("clients:write", async ({ ctx, params }) => {
  await deleteNote(ctx, ...ids(params));
  return new Response(null, { status: 204 });
});

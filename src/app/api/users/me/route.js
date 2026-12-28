import { z } from "zod";
import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { db } from "@/server/db";
import { phone, publicUser } from "@/server/modules/auth";

const patch = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: phone.nullable().optional(),
});

export const GET = authed(async ({ actor }) => Response.json({ user: publicUser(actor.user) }), {
  allowPending: true,
});

export const PATCH = authed(
  async ({ actor, request }) => {
    const data = await parseJson(request, patch);
    const user = await db().user.update({ where: { id: actor.user.id }, data });
    return Response.json({ user: publicUser(user) });
  },
  { allowPending: true },
);

import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { addMember, listMembers, memberAdd } from "@/server/modules/workspaces";

export const GET = inWorkspace("members:read", async ({ ctx }) =>
  Response.json({ items: await listMembers(ctx) }),
);
export const POST = inWorkspace("members:manage", async ({ ctx, request }) =>
  Response.json({ member: await addMember(ctx, await parseJson(request, memberAdd)) }, { status: 201 }),
);

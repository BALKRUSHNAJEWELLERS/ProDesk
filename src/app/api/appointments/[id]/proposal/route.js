import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { answerProposal, proposalAnswer } from "@/server/modules/appointments";

export const POST = inWorkspace("appointments:write", async ({ ctx, request, params }) =>
  Response.json({
    appointment: await answerProposal(
      ctx,
      z.uuid().parse(params.id),
      await parseJson(request, proposalAnswer),
    ),
  }),
);

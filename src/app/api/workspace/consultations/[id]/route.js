import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { actAsProfessional, proAction } from "@/server/modules/consultations";

export const PATCH = inWorkspace("clients:write", async ({ ctx, request, params }) => {
  const c = await actAsProfessional(ctx, z.uuid().parse(params.id), await parseJson(request, proAction));
  return Response.json({
    consultation: {
      id: c.id,
      status: c.status,
      startsAt: c.startsAt,
      proposedStartsAt: c.proposedStartsAt,
      clientRecordId: c.clientRecordId,
      appointmentId: c.appointmentId,
    },
  });
});

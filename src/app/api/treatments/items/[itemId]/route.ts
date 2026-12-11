import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { updateTreatmentItemStatus } from "@/modules/dental-emr/service";

const statusSchema = z.object({
  status: z.enum(["PLANNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ itemId: string }> }
) {
  try {
    const { itemId } = await context.params;
    const ctx = await requirePermission("treatments:edit");
    const body = await request.json();
    const { status } = statusSchema.parse(body);
    const meta = extractRequestMeta(request.headers);

    const updated = await updateTreatmentItemStatus(ctx, itemId, status, meta);
    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

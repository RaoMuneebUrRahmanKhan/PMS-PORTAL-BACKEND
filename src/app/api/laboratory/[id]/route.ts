import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { updateLabOrderStatusSchema } from "@/modules/laboratory/schemas";
import { updateLabOrderStatus } from "@/modules/laboratory/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await requirePermission("laboratory:edit");
    const body = await request.json();
    const input = updateLabOrderStatusSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const updated = await updateLabOrderStatus(ctx, id, input, meta);
    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

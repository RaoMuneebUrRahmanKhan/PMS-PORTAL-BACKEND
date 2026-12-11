import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { recordPaymentSchema } from "@/modules/billing/schemas";
import { recordInvoicePayment } from "@/modules/billing/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await requirePermission("billing:edit");
    const body = await request.json();
    const input = recordPaymentSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const result = await recordInvoicePayment(ctx, id, input, meta);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

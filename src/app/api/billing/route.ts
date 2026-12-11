import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { createInvoiceSchema } from "@/modules/billing/schemas";
import { createInvoice, listInvoices } from "@/modules/billing/service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission("billing:view");
    const { searchParams } = new URL(request.url);
    const branchId = searchParams.get("branchId") || undefined;
    const patientId = searchParams.get("patientId") || undefined;
    const status = searchParams.get("status") || undefined;

    const items = await listInvoices(ctx, { branchId, patientId, status });
    return NextResponse.json({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = createInvoiceSchema.parse(body);
    const ctx = await requirePermission("billing:create", {
      branchId: input.branchId,
    });
    const meta = extractRequestMeta(request.headers);
    const created = await createInvoice(ctx, input, meta);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { createLabOrderSchema } from "@/modules/laboratory/schemas";
import { createLabOrder, listLabOrders } from "@/modules/laboratory/service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission("laboratory:view");
    const { searchParams } = new URL(request.url);
    const branchId = searchParams.get("branchId") || undefined;
    const status = searchParams.get("status") || undefined;
    const items = await listLabOrders(ctx, { branchId, status });
    return NextResponse.json({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = createLabOrderSchema.parse(body);
    const ctx = await requirePermission("laboratory:create", {
      branchId: input.branchId,
    });
    const meta = extractRequestMeta(request.headers);
    const created = await createLabOrder(ctx, input, meta);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { dispenseMedicationSchema } from "@/modules/inventory/schemas";
import {
  dispenseMedication,
  listInventoryOverview,
} from "@/modules/inventory/service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission("pharmacy:view");
    const { searchParams } = new URL(request.url);
    const branchId = searchParams.get("branchId") || undefined;
    const data = await listInventoryOverview(ctx, {
      medicationsOnly: true,
      branchId,
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = dispenseMedicationSchema.parse(body);
    const ctx = await requirePermission("pharmacy:create", {
      branchId: input.branchId,
    });
    const meta = extractRequestMeta(request.headers);
    const result = await dispenseMedication(ctx, input, meta);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

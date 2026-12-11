import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { treatmentPlanSchema } from "@/modules/dental-emr/schemas";
import {
  createTreatmentPlan,
  listTreatmentPlans,
} from "@/modules/dental-emr/service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission("treatments:view");
    const { searchParams } = new URL(request.url);
    const patientId = searchParams.get("patientId") || undefined;
    const branchId = searchParams.get("branchId") || undefined;

    const items = await listTreatmentPlans(ctx, { patientId, branchId });
    return NextResponse.json({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = treatmentPlanSchema.parse(body);
    const ctx = await requirePermission("treatments:create", {
      branchId: input.branchId,
    });
    const meta = extractRequestMeta(request.headers);
    const created = await createTreatmentPlan(ctx, input, meta);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

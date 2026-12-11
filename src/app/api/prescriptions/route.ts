import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { prescriptionSchema } from "@/modules/dental-emr/schemas";
import {
  createPrescription,
  listPrescriptions,
} from "@/modules/dental-emr/service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission("dental_emr:view");
    const { searchParams } = new URL(request.url);
    const patientId = searchParams.get("patientId") || undefined;
    const branchId = searchParams.get("branchId") || undefined;

    const items = await listPrescriptions(ctx, { patientId, branchId });
    return NextResponse.json({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = prescriptionSchema.parse(body);
    const ctx = await requirePermission("dental_emr:create", {
      branchId: input.branchId,
    });
    const meta = extractRequestMeta(request.headers);
    const created = await createPrescription(ctx, input, meta);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

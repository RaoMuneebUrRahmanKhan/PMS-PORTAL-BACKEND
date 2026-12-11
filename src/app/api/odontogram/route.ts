import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError, ValidationError } from "@/lib/errors";
import { odontogramEntrySchema } from "@/modules/dental-emr/schemas";
import {
  listOdontogramEntries,
  recordOdontogramEntry,
} from "@/modules/dental-emr/service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission("dental_emr:view");
    const { searchParams } = new URL(request.url);
    const patientId = searchParams.get("patientId");
    if (!patientId) {
      throw new ValidationError("patientId query parameter is required.");
    }
    const items = await listOdontogramEntries(ctx, patientId);
    return NextResponse.json({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = odontogramEntrySchema.parse(body);
    const ctx = await requirePermission("dental_emr:create", {
      branchId: input.branchId,
    });
    const meta = extractRequestMeta(request.headers);
    const created = await recordOdontogramEntry(ctx, input, meta);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

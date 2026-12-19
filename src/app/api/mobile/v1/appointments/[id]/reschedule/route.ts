import { NextResponse } from "next/server";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { mobileRescheduleSchema } from "@/modules/mobile-portal/schemas";
import { rescheduleMobileAppointment } from "@/modules/mobile-portal/patient-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePatientAuth(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = mobileRescheduleSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const result = await rescheduleMobileAppointment(ctx, id, parsed, meta);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

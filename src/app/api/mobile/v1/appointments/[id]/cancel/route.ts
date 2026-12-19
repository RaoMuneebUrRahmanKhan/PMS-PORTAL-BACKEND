import { NextResponse } from "next/server";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { mobileCancelSchema } from "@/modules/mobile-portal/schemas";
import { cancelMobileAppointment } from "@/modules/mobile-portal/patient-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePatientAuth(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = mobileCancelSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const result = await cancelMobileAppointment(
      ctx,
      id,
      parsed.reason,
      meta
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

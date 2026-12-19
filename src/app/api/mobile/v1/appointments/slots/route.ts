import { NextResponse } from "next/server";
import { handleApiError, ValidationError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { getMobileAvailableSlots } from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const { searchParams } = new URL(request.url);
    const doctorId = searchParams.get("doctorId") ?? "";
    const branchId = searchParams.get("branchId") ?? "";
    const date = searchParams.get("date") ?? "";
    const durationParam = searchParams.get("durationMinutes");
    const excludeAppointmentId =
      searchParams.get("excludeAppointmentId") ?? undefined;

    if (!doctorId || !branchId || !date) {
      throw new ValidationError("doctorId, branchId, and date are required.");
    }

    const result = await getMobileAvailableSlots(ctx, {
      doctorId,
      branchId,
      date,
      durationMinutes: durationParam ? Number(durationParam) : undefined,
      excludeAppointmentId,
    });
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

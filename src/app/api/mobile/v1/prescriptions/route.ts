import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { listMobilePrescriptions } from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const prescriptions = await listMobilePrescriptions(ctx);
    return NextResponse.json({ prescriptions });
  } catch (error) {
    return handleApiError(error);
  }
}

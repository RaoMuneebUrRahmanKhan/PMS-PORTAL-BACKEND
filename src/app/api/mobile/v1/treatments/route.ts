import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { listMobileTreatments } from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const treatmentPlans = await listMobileTreatments(ctx);
    return NextResponse.json({ treatmentPlans });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { listMobileDoctors } from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    await requirePatientAuth(request);
    const { searchParams } = new URL(request.url);
    const branchId = searchParams.get("branchId") ?? undefined;
    const doctors = await listMobileDoctors(branchId);
    return NextResponse.json({ doctors });
  } catch (error) {
    return handleApiError(error);
  }
}

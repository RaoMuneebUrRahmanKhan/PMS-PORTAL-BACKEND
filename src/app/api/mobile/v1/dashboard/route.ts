import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { getMobileDashboard } from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const dashboard = await getMobileDashboard(ctx);
    return NextResponse.json(dashboard);
  } catch (error) {
    return handleApiError(error);
  }
}

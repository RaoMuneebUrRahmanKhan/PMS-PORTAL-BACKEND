import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { listMobileBilling } from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const billing = await listMobileBilling(ctx);
    return NextResponse.json(billing);
  } catch (error) {
    return handleApiError(error);
  }
}

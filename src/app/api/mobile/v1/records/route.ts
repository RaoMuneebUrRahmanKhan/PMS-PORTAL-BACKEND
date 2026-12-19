import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { getMobileRecords } from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const records = await getMobileRecords(ctx);
    return NextResponse.json(records);
  } catch (error) {
    return handleApiError(error);
  }
}

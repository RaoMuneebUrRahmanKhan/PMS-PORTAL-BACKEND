import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { listMobileBranches } from "@/modules/mobile-portal/patient-service";

export async function GET() {
  try {
    const branches = await listMobileBranches();
    return NextResponse.json({ branches });
  } catch (error) {
    return handleApiError(error);
  }
}

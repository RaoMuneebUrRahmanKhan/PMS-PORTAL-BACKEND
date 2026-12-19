import { NextResponse } from "next/server";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { patientRefreshSchema } from "@/modules/mobile-portal/schemas";
import { refreshPatientSession } from "@/modules/mobile-portal/auth-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = patientRefreshSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const result = await refreshPatientSession(parsed.refreshToken, meta);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

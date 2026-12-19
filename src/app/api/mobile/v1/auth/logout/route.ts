import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { logoutPatientSession } from "@/modules/mobile-portal/auth-service";

export async function POST(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const result = await logoutPatientSession(ctx.sessionId);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

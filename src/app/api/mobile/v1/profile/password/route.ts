import { NextResponse } from "next/server";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { mobileChangePasswordSchema } from "@/modules/mobile-portal/schemas";
import { changePatientPassword } from "@/modules/mobile-portal/patient-service";

export async function POST(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const body = await request.json();
    const parsed = mobileChangePasswordSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const result = await changePatientPassword(
      ctx,
      parsed.currentPassword,
      parsed.newPassword,
      meta
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

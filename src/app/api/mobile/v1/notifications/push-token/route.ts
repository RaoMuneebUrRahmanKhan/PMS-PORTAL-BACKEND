import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { mobilePushTokenSchema } from "@/modules/mobile-portal/schemas";
import { registerMobilePushToken } from "@/modules/mobile-portal/patient-service";

export async function POST(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const body = await request.json();
    const parsed = mobilePushTokenSchema.parse(body);
    const result = await registerMobilePushToken(ctx, parsed);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

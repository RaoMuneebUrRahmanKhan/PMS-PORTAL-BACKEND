import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requestOtpSchema } from "@/modules/mobile-portal/schemas";
import { requestPatientOtp } from "@/modules/mobile-portal/auth-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = requestOtpSchema.parse(body);
    const result = await requestPatientOtp(parsed);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { verifyOtpSchema } from "@/modules/mobile-portal/schemas";
import { verifyPatientOtp } from "@/modules/mobile-portal/auth-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = verifyOtpSchema.parse(body);
    const result = await verifyPatientOtp(parsed);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { resetPasswordSchema } from "@/modules/mobile-portal/schemas";
import { resetPatientPassword } from "@/modules/mobile-portal/auth-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = resetPasswordSchema.parse(body);
    const result = await resetPatientPassword(parsed);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

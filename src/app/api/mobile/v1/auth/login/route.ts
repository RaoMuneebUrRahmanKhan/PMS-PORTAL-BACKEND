import { NextResponse } from "next/server";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { patientLoginSchema } from "@/modules/mobile-portal/schemas";
import { loginPatientAccount } from "@/modules/mobile-portal/auth-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = patientLoginSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const result = await loginPatientAccount(parsed, meta);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { patientRegisterSchema } from "@/modules/mobile-portal/schemas";
import { registerPatientAccount } from "@/modules/mobile-portal/auth-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = patientRegisterSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const result = await registerPatientAccount(parsed, meta);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

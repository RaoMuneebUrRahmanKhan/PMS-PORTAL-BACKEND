import { NextResponse } from "next/server";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import {
  mobileDeleteAccountSchema,
  mobileUpdateProfileSchema,
} from "@/modules/mobile-portal/schemas";
import {
  deletePatientAccount,
  getMobileProfile,
  updateMobileProfile,
} from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const profile = await getMobileProfile(ctx);
    return NextResponse.json(profile);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const body = await request.json();
    const parsed = mobileUpdateProfileSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const profile = await updateMobileProfile(ctx, parsed, meta);
    return NextResponse.json(profile);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const body = await request.json();
    const parsed = mobileDeleteAccountSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const result = await deletePatientAccount(ctx, parsed.password, meta);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

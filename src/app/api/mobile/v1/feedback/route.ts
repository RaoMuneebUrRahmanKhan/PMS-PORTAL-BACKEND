import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { mobileFeedbackSchema } from "@/modules/mobile-portal/schemas";
import {
  listMobileFeedback,
  submitMobileFeedback,
} from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const feedback = await listMobileFeedback(ctx);
    return NextResponse.json({ feedback });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const body = await request.json();
    const parsed = mobileFeedbackSchema.parse(body);
    const entry = await submitMobileFeedback(ctx, parsed);
    return NextResponse.json({ feedback: entry }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import { mobileBookAppointmentSchema } from "@/modules/mobile-portal/schemas";
import {
  bookMobileAppointment,
  listMobileAppointments,
} from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const { searchParams } = new URL(request.url);
    const filter =
      (searchParams.get("filter") as
        | "upcoming"
        | "completed"
        | "cancelled"
        | "all"
        | null) ?? "all";
    const appointments = await listMobileAppointments(ctx, filter);
    return NextResponse.json({ appointments });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const body = await request.json();
    const parsed = mobileBookAppointmentSchema.parse(body);
    const idempotencyKey = request.headers.get("idempotency-key");
    const meta = extractRequestMeta(request.headers);
    const result = await bookMobileAppointment(ctx, parsed, idempotencyKey, meta);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

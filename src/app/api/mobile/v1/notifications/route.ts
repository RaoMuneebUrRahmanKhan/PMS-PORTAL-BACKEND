import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requirePatientAuth } from "@/lib/mobile-auth";
import {
  listMobileNotifications,
  markMobileNotificationsRead,
} from "@/modules/mobile-portal/patient-service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const notifications = await listMobileNotifications(ctx);
    return NextResponse.json({ notifications });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requirePatientAuth(request);
    const body = await request.json().catch(() => ({}));
    const notificationId =
      typeof body?.notificationId === "string" ? body.notificationId : undefined;
    const result = await markMobileNotificationsRead(ctx, notificationId);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

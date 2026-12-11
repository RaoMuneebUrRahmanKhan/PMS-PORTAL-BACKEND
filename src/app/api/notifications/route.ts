import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { sendNotificationSchema } from "@/modules/notifications/schemas";
import {
  dispatchNotification,
  listNotificationLogs,
  listNotificationTemplates,
} from "@/modules/notifications/service";

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission("notifications:view");
    const { searchParams } = new URL(request.url);
    const branchId = searchParams.get("branchId") || undefined;
    const patientId = searchParams.get("patientId") || undefined;

    const [logs, templates] = await Promise.all([
      listNotificationLogs(ctx, { branchId, patientId }),
      listNotificationTemplates(ctx),
    ]);
    return NextResponse.json({ logs, templates });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = sendNotificationSchema.parse(body);
    const ctx = await requirePermission("notifications:create", {
      branchId: input.branchId,
    });
    const meta = extractRequestMeta(request.headers);
    const result = await dispatchNotification(ctx, input, meta);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

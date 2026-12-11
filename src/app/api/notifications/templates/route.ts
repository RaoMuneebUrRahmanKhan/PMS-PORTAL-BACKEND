import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { upsertTemplateSchema } from "@/modules/notifications/schemas";
import { upsertNotificationTemplate } from "@/modules/notifications/service";

export async function PUT(request: Request) {
  try {
    const ctx = await requirePermission("notifications:manage");
    const body = await request.json();
    const input = upsertTemplateSchema.parse(body);
    const meta = extractRequestMeta(request.headers);
    const saved = await upsertNotificationTemplate(ctx, input, meta);
    return NextResponse.json(saved);
  } catch (err) {
    return handleApiError(err);
  }
}

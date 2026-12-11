import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { extractRequestMeta } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import {
  deletePatientDocument,
  getPatientDocumentDownloadUrl,
} from "@/modules/patients/service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  try {
    const { id, docId } = await context.params;
    const ctx = await requirePermission("patients:view");
    const { signedUrl } = await getPatientDocumentDownloadUrl(ctx, id, docId);

    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  try {
    const { id, docId } = await context.params;
    const ctx = await requirePermission("patients:manage");
    const meta = extractRequestMeta(request.headers);
    await deletePatientDocument(ctx, id, docId, meta);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}

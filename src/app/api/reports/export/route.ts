import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { handleApiError } from "@/lib/errors";
import { exportReportsCsv } from "@/modules/reports/service";

export async function GET() {
  try {
    const ctx = await requirePermission("reports:export");
    const csv = await exportReportsCsv(ctx);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="davinci-pms-report.csv"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

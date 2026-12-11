import { requireAuth, hasPermission } from "@/lib/permissions";
import { AccessDenied } from "@/components/shared/access-denied";
import { getReportsAnalytics } from "@/modules/reports/service";
import { ReportsWorkspace } from "@/modules/reports/components/reports-workspace";

export const metadata = {
  title: "Reports & Analytics",
};

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "reports:view")) {
    return <AccessDenied requiredPermission="reports:view" />;
  }

  const data = await getReportsAnalytics(ctx);

  return (
    <ReportsWorkspace
      data={data}
      canExport={hasPermission(ctx, "reports:export")}
    />
  );
}

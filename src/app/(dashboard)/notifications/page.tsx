import { requireAuth, hasPermission } from "@/lib/permissions";
import { AccessDenied } from "@/components/shared/access-denied";
import { listPatients } from "@/modules/patients/service";
import {
  listNotificationLogs,
  listNotificationTemplates,
} from "@/modules/notifications/service";
import { NotificationsWorkspace } from "@/modules/notifications/components/notifications-workspace";

export const metadata = {
  title: "Notifications & Reminders",
};

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "notifications:view")) {
    return <AccessDenied requiredPermission="notifications:view" />;
  }

  const [patientsData, logs, templates] = await Promise.all([
    listPatients(ctx, { status: "ACTIVE", page: 1, pageSize: 50 }),
    listNotificationLogs(ctx),
    listNotificationTemplates(ctx),
  ]);

  const defaultBranchId =
    ctx.activeBranchId ?? ctx.authorizedBranches[0]?.id ?? "";

  return (
    <NotificationsWorkspace
      patients={patientsData.items.map((p) => ({
        id: p.id,
        patientCode: p.patientCode,
        firstName: p.firstName,
        lastName: p.lastName,
      }))}
      branches={ctx.authorizedBranches.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
      }))}
      defaultBranchId={defaultBranchId}
      initialLogs={logs}
      initialTemplates={templates}
      canSend={hasPermission(ctx, "notifications:create")}
      canManage={hasPermission(ctx, "notifications:manage")}
    />
  );
}

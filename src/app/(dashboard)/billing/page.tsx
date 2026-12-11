import { requireAuth, hasPermission } from "@/lib/permissions";
import { AccessDenied } from "@/components/shared/access-denied";
import { listPatients } from "@/modules/patients/service";
import { listInvoices } from "@/modules/billing/service";
import { BillingWorkspace } from "@/modules/billing/components/billing-workspace";

export const metadata = {
  title: "Billing & Payments",
};

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "billing:view")) {
    return <AccessDenied requiredPermission="billing:view" />;
  }

  const [patientsData, invoices] = await Promise.all([
    listPatients(ctx, { status: "ACTIVE", page: 1, pageSize: 50 }),
    listInvoices(ctx),
  ]);

  const defaultBranchId =
    ctx.activeBranchId ?? ctx.authorizedBranches[0]?.id ?? "";

  return (
    <BillingWorkspace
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
      initialInvoices={invoices}
      canCreate={hasPermission(ctx, "billing:create")}
      canEdit={hasPermission(ctx, "billing:edit")}
    />
  );
}

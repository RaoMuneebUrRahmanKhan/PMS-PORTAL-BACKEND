import { requireAuth, hasPermission } from "@/lib/permissions";
import { AccessDenied } from "@/components/shared/access-denied";
import { listPatients } from "@/modules/patients/service";
import { listDoctors } from "@/modules/doctors/service";
import { listLabOrders } from "@/modules/laboratory/service";
import { LaboratoryWorkspace } from "@/modules/laboratory/components/laboratory-workspace";

export const metadata = {
  title: "Dental Laboratory",
};

export const dynamic = "force-dynamic";

export default async function LaboratoryPage() {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "laboratory:view")) {
    return <AccessDenied requiredPermission="laboratory:view" />;
  }

  const [patientsData, doctors, orders] = await Promise.all([
    listPatients(ctx, { status: "ACTIVE", page: 1, pageSize: 50 }),
    listDoctors(ctx),
    listLabOrders(ctx),
  ]);

  const defaultBranchId =
    ctx.activeBranchId ?? ctx.authorizedBranches[0]?.id ?? "";

  return (
    <LaboratoryWorkspace
      patients={patientsData.items.map((p) => ({
        id: p.id,
        patientCode: p.patientCode,
        firstName: p.firstName,
        lastName: p.lastName,
      }))}
      doctors={doctors.map((d) => ({
        id: d.id,
        firstName: d.firstName,
        lastName: d.lastName,
      }))}
      branches={ctx.authorizedBranches.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
      }))}
      defaultBranchId={defaultBranchId}
      initialOrders={orders}
      canCreate={hasPermission(ctx, "laboratory:create")}
      canEdit={hasPermission(ctx, "laboratory:edit")}
    />
  );
}

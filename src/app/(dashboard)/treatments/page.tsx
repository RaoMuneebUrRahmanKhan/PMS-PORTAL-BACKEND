import { requireAuth, hasPermission } from "@/lib/permissions";
import { AccessDenied } from "@/components/shared/access-denied";
import { listPatients } from "@/modules/patients/service";
import { listDoctors } from "@/modules/doctors/service";
import { listTreatmentPlans } from "@/modules/dental-emr/service";
import { TreatmentsWorkspace } from "@/modules/dental-emr/components/treatments-workspace";

export const metadata = {
  title: "Treatment Plans",
};

export const dynamic = "force-dynamic";

export default async function TreatmentsPage() {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "treatments:view")) {
    return <AccessDenied requiredPermission="treatments:view" />;
  }

  const [patientsData, doctors, plans] = await Promise.all([
    listPatients(ctx, { status: "ACTIVE", page: 1, pageSize: 50 }),
    listDoctors(ctx),
    listTreatmentPlans(ctx),
  ]);

  const defaultBranchId =
    ctx.activeBranchId ?? ctx.authorizedBranches[0]?.id ?? "";

  return (
    <TreatmentsWorkspace
      patients={patientsData.items.map((p) => ({
        id: p.id,
        patientCode: p.patientCode,
        firstName: p.firstName,
        lastName: p.lastName,
      }))}
      doctors={doctors.map((d) => ({
        id: d.id,
        doctorCode: d.doctorCode,
        firstName: d.firstName,
        lastName: d.lastName,
        specialization: d.specialization,
      }))}
      branches={ctx.authorizedBranches.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
      }))}
      defaultBranchId={defaultBranchId}
      initialPlans={plans}
      canCreate={hasPermission(ctx, "treatments:create")}
      canEdit={hasPermission(ctx, "treatments:edit")}
    />
  );
}

import { requireAuth, hasPermission } from "@/lib/permissions";
import { AccessDenied } from "@/components/shared/access-denied";
import { listPatients } from "@/modules/patients/service";
import { listDoctors } from "@/modules/doctors/service";
import { listConsultations, listPrescriptions } from "@/modules/dental-emr/service";
import { DentalEmrWorkspace } from "@/modules/dental-emr/components/dental-emr-workspace";

export const metadata = {
  title: "Dental EMR & Prescriptions",
};

export const dynamic = "force-dynamic";

export default async function DentalRecordsPage() {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "dental_emr:view")) {
    return <AccessDenied requiredPermission="dental_emr:view" />;
  }

  const [patientsData, doctors, consultations, prescriptions] = await Promise.all([
    listPatients(ctx, { status: "ACTIVE", page: 1, pageSize: 50 }),
    listDoctors(ctx),
    listConsultations(ctx),
    listPrescriptions(ctx),
  ]);

  const defaultBranchId =
    ctx.activeBranchId ?? ctx.authorizedBranches[0]?.id ?? "";

  return (
    <DentalEmrWorkspace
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
      initialConsultations={consultations}
      initialPrescriptions={prescriptions}
      canCreate={hasPermission(ctx, "dental_emr:create")}
    />
  );
}

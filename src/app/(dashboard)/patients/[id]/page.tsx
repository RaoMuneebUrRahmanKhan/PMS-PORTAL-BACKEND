import { requireAuth, hasPermission } from "@/lib/permissions";
import { getPatientById } from "@/modules/patients/service";
import { getPatientVisitHistory } from "@/modules/dental-emr/service";
import { AccessDenied } from "@/components/shared/access-denied";
import { PatientProfile } from "@/modules/patients/components/patient-profile";

export const metadata = {
  title: "Patient Profile",
};

export const dynamic = "force-dynamic";

export default async function PatientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "patients:view")) {
    return <AccessDenied requiredPermission="patients:view" />;
  }

  const [patient, clinicalTimeline] = await Promise.all([
    getPatientById(ctx, id),
    hasPermission(ctx, "dental_emr:view")
      ? getPatientVisitHistory(ctx, id)
      : Promise.resolve([]),
  ]);
  const defaultBranchId =
    ctx.activeBranchId ?? ctx.authorizedBranches[0]?.id ?? "";

  return (
    <PatientProfile
      patient={patient}
      clinicalTimeline={clinicalTimeline}
      branchOptions={ctx.authorizedBranches.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
      }))}
      defaultBranchId={defaultBranchId}
      canEdit={hasPermission(ctx, "patients:edit")}
      canManageDocuments={hasPermission(ctx, "patients:manage")}
      canCreateAppointment={hasPermission(ctx, "appointments:create")}
    />
  );
}

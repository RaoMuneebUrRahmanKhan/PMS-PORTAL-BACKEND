import { requireAuth, hasPermission } from "@/lib/permissions";
import { listPatients } from "@/modules/patients/service";
import { AccessDenied } from "@/components/shared/access-denied";
import { OdontogramChart } from "@/modules/dental-emr/components/odontogram-chart";

export const metadata = { title: "Odontogram" };
export const dynamic = "force-dynamic";

export default async function OdontogramPage() {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "dental_emr:view")) {
    return <AccessDenied requiredPermission="dental_emr:view" />;
  }

  const patientsData = await listPatients(ctx, {
    status: "ACTIVE",
    page: 1,
    pageSize: 50,
  });

  const activeBranch = ctx.activeBranchId
    ? ctx.authorizedBranches.find((b) => b.id === ctx.activeBranchId)
    : null;

  const activeBranchLabel = activeBranch
    ? `${activeBranch.name} (${activeBranch.code})`
    : "All Branches (Consolidated)";

  const defaultBranchId =
    ctx.activeBranchId ?? ctx.authorizedBranches[0]?.id ?? "";

  return (
    <OdontogramChart
      patients={patientsData.items.map((p) => ({
        id: p.id,
        patientCode: p.patientCode,
        firstName: p.firstName,
        lastName: p.lastName,
        phone: p.phone,
      }))}
      defaultBranchId={defaultBranchId}
      canEdit={hasPermission(ctx, "dental_emr:create") || hasPermission(ctx, "dental_emr:edit")}
      activeBranchLabel={activeBranchLabel}
    />
  );
}

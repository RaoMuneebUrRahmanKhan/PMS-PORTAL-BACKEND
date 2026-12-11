import { requireAuth, hasPermission } from "@/lib/permissions";
import { AccessDenied } from "@/components/shared/access-denied";
import { listPatients } from "@/modules/patients/service";
import { listInventoryOverview } from "@/modules/inventory/service";
import { PharmacyWorkspace } from "@/modules/inventory/components/pharmacy-workspace";

export const metadata = {
  title: "Pharmacy",
};

export const dynamic = "force-dynamic";

export default async function PharmacyPage() {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "pharmacy:view")) {
    return <AccessDenied requiredPermission="pharmacy:view" />;
  }

  const [patientsData, inventoryData] = await Promise.all([
    listPatients(ctx, { status: "ACTIVE", page: 1, pageSize: 50 }),
    listInventoryOverview(ctx, { medicationsOnly: true }),
  ]);

  const defaultBranchId =
    ctx.activeBranchId ?? ctx.authorizedBranches[0]?.id ?? "";

  return (
    <PharmacyWorkspace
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
      initialBatches={inventoryData.batches}
      canDispense={hasPermission(ctx, "pharmacy:create")}
    />
  );
}

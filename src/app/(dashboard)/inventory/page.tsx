import { requireAuth, hasPermission } from "@/lib/permissions";
import { AccessDenied } from "@/components/shared/access-denied";
import { listInventoryOverview } from "@/modules/inventory/service";
import { InventoryWorkspace } from "@/modules/inventory/components/inventory-workspace";

export const metadata = {
  title: "Inventory & Transfers",
};

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "inventory:view")) {
    return <AccessDenied requiredPermission="inventory:view" />;
  }

  const data = await listInventoryOverview(ctx);
  const defaultBranchId =
    ctx.activeBranchId ?? ctx.authorizedBranches[0]?.id ?? "";

  return (
    <InventoryWorkspace
      branches={ctx.authorizedBranches.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
      }))}
      defaultBranchId={defaultBranchId}
      initialItems={data.items}
      initialBatches={data.batches}
      canCreate={hasPermission(ctx, "inventory:create")}
      canManage={hasPermission(ctx, "inventory:manage")}
    />
  );
}

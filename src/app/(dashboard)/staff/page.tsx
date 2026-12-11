import { requireAuth, hasPermission } from "@/lib/permissions";
import { listUsers } from "@/modules/users/service";
import { listBranches } from "@/modules/branches/service";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { AccessDenied } from "@/components/shared/access-denied";
import { StaffManager } from "@/modules/users/components/staff-manager";
import type { RoleScope } from "@/types/enums";

export const metadata = {
  title: "Staff & Users",
};

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const ctx = await requireAuth();
  if (!hasPermission(ctx, "users:view")) {
    return <AccessDenied requiredPermission="users:view" />;
  }

  const supabase = createSupabaseAdminClient();
  const [users, branches, { data: rolesRaw }] = await Promise.all([
    listUsers(ctx),
    listBranches(ctx, { status: "ACTIVE" }),
    supabase
      .from("roles")
      .select("id, code, name, scope")
      .eq("organization_id", ctx.organizationId)
      .eq("is_active", true)
      .order("is_system", { ascending: false })
      .order("name", { ascending: true }),
  ]);

  const roles = (rolesRaw ?? []).map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    scope: r.scope as RoleScope,
  }));

  return (
    <StaffManager
      initialUsers={users}
      branchOptions={branches.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
        city: b.city,
      }))}
      roleOptions={roles}
      canCreate={hasPermission(ctx, "users:create")}
      canEdit={hasPermission(ctx, "users:edit")}
      isSuperAdmin={ctx.isSuperAdmin}
    />
  );
}

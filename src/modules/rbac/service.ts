import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { recordAuditLog, type RequestMeta } from "@/lib/audit";
import type { AuthContext } from "@/lib/permissions";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { SYSTEM_MODULES } from "@/lib/rbac-catalog";
import type { RoleScope } from "@/types/enums";
import type { CreateRoleInput, UpdateRoleInput } from "./schemas";

const SUPER_ADMIN_LOCKED_PERMISSIONS = [
  "dashboard:view",
  "branches:view",
  "branches:manage",
  "users:view",
  "users:manage",
  "roles:view",
  "roles:edit",
  "roles:manage",
  "audit_logs:view",
  "settings:view",
  "settings:edit",
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRoleRow(r: any) {
  return {
    id: r.id,
    organizationId: r.organization_id,
    code: r.code,
    name: r.name,
    description: r.description,
    scope: r.scope as RoleScope,
    isSystem: r.is_system,
    isActive: r.is_active,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

export async function listRolesAndPermissions(ctx: AuthContext) {
  const supabase = createSupabaseAdminClient();
  const [{ data: rolesRaw }, { data: permissionsRaw }, { data: userRolesRaw }] =
    await Promise.all([
      supabase
        .from("roles")
        .select(
          `
          *,
          role_permissions (
            permission:permissions ( code )
          )
        `
        )
        .eq("organization_id", ctx.organizationId)
        .order("is_system", { ascending: false })
        .order("scope", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("permissions")
        .select("*")
        .order("module", { ascending: true })
        .order("action", { ascending: true }),
      supabase.from("user_roles").select("role_id"),
    ]);

  const roleUserCount = new Map<string, number>();
  for (const ur of userRolesRaw ?? []) {
    roleUserCount.set(ur.role_id, (roleUserCount.get(ur.role_id) ?? 0) + 1);
  }

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    roles: (rolesRaw ?? []).map((r: any) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description,
      scope: r.scope as RoleScope,
      isSystem: r.is_system,
      isActive: r.is_active,
      assignedUsersCount: roleUserCount.get(r.id) ?? 0,
      permissionCodes: (r.role_permissions ?? [])
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((rp: any) => rp.permission?.code)
        .filter(Boolean) as string[],
      createdAt: new Date(r.created_at),
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    permissions: (permissionsRaw ?? []).map((p: any) => ({
      id: p.id,
      module: p.module,
      action: p.action,
      code: p.code,
      description: p.description,
      createdAt: new Date(p.created_at),
    })),
    modules: SYSTEM_MODULES,
  };
}

export async function createRole(
  ctx: AuthContext,
  input: CreateRoleInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("roles")
    .select("id")
    .eq("organization_id", ctx.organizationId)
    .or(`code.eq.${input.code},name.eq.${input.name}`)
    .maybeSingle();

  if (existing) {
    throw new ConflictError("A role with this code or name already exists.");
  }

  const { data: validPerms } =
    input.permissionCodes.length > 0
      ? await supabase
          .from("permissions")
          .select("id, code")
          .in("code", input.permissionCodes)
      : { data: [] };

  const roleId = crypto.randomUUID();
  const { data: role, error } = await supabase
    .from("roles")
    .insert({
      id: roleId,
      organization_id: ctx.organizationId,
      code: input.code,
      name: input.name,
      description: input.description || null,
      scope: input.scope,
      is_system: false,
      is_active: true,
    })
    .select()
    .single();

  if (error || !role) {
    throw new Error(`Failed to create role: ${error?.message}`);
  }

  if ((validPerms ?? []).length > 0) {
    await supabase.from("role_permissions").insert(
      (validPerms ?? []).map((p) => ({
        role_id: role.id,
        permission_id: p.id,
      }))
    );
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: null,
    actorUserId: ctx.userId,
    action: "ROLE_CREATED",
    entityType: "Role",
    entityId: role.id,
    summary: `Created custom role "${role.name}" (${role.code}) with ${(validPerms ?? []).length} permissions`,
    newValues: {
      code: role.code,
      name: role.name,
      scope: role.scope,
      permissions: (validPerms ?? []).map((p) => p.code),
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapRoleRow(role);
}

export async function updateRole(
  ctx: AuthContext,
  roleId: string,
  input: UpdateRoleInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("roles")
    .select(
      `
      *,
      role_permissions (
        permission:permissions ( code )
      )
    `
    )
    .eq("id", roleId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Role not found.");
  }

  const prevCodes: string[] = (existing.role_permissions ?? [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((rp: any) => rp.permission?.code)
    .filter(Boolean)
    .sort();

  let nextCodes = prevCodes;
  if (input.permissionCodes) {
    const requestedSet = new Set(input.permissionCodes);
    if (existing.code === "SUPER_ADMIN") {
      for (const locked of SUPER_ADMIN_LOCKED_PERMISSIONS) {
        requestedSet.add(locked);
      }
    }
    nextCodes = Array.from(requestedSet).sort();
  }

  const { data: validPerms } =
    nextCodes.length > 0
      ? await supabase.from("permissions").select("id, code").in("code", nextCodes)
      : { data: [] };

  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (input.name !== undefined && !existing.is_system) {
    updatePayload.name = input.name;
  }
  if (input.description !== undefined) {
    updatePayload.description = input.description || null;
  }

  const { data: updated, error } = await supabase
    .from("roles")
    .update(updatePayload)
    .eq("id", roleId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to update role: ${error?.message}`);
  }

  if (input.permissionCodes) {
    await supabase.from("role_permissions").delete().eq("role_id", roleId);
    if ((validPerms ?? []).length > 0) {
      await supabase.from("role_permissions").insert(
        (validPerms ?? []).map((p) => ({
          role_id: roleId,
          permission_id: p.id,
        }))
      );
    }
  }

  const added = nextCodes.filter((c) => !prevCodes.includes(c));
  const removed = prevCodes.filter((c) => !nextCodes.includes(c));

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: null,
    actorUserId: ctx.userId,
    action: "ROLE_PERMISSIONS_UPDATED",
    entityType: "Role",
    entityId: roleId,
    summary: `Updated role "${updated.name}" (+${added.length} / -${removed.length} permissions)`,
    previousValues: { permissionsCount: prevCodes.length, removed },
    newValues: { permissionsCount: nextCodes.length, added },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapRoleRow(updated);
}

export async function deleteRole(
  ctx: AuthContext,
  roleId: string,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("roles")
    .select("*")
    .eq("id", roleId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Role not found.");
  }
  if (existing.is_system) {
    throw new ValidationError("Built-in system roles cannot be deleted.");
  }

  const { count: assignedCount } = await supabase
    .from("user_roles")
    .select("id", { count: "exact", head: true })
    .eq("role_id", roleId);

  if ((assignedCount ?? 0) > 0) {
    throw new ValidationError(
      `Cannot delete role "${existing.name}" while assigned to ${assignedCount} staff record(s).`
    );
  }

  await supabase.from("roles").delete().eq("id", roleId);
  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: null,
    actorUserId: ctx.userId,
    action: "ROLE_DELETED",
    entityType: "Role",
    entityId: roleId,
    summary: `Deleted custom role "${existing.name}" (${existing.code})`,
    previousValues: { code: existing.code, name: existing.name },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
}

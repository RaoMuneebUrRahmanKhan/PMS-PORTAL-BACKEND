import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { hashPassword } from "@/lib/password";
import { nextSequenceCode, recordAuditLog, type RequestMeta } from "@/lib/audit";
import {
  canAccessBranch,
  resolveScopedBranchIds,
  type AuthContext,
} from "@/lib/permissions-core";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import type { RoleScope, UserStatus } from "@/types/enums";
import type { CreateUserInput, UpdateUserInput } from "./schemas";

export interface UserListFilters {
  search?: string;
  status?: "ALL" | UserStatus;
  branchId?: string;
  roleId?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapUserRow(u: any) {
  return {
    id: u.id,
    organizationId: u.organization_id,
    employeeCode: u.employee_code,
    email: u.email,
    firstName: u.first_name,
    lastName: u.last_name,
    phone: u.phone,
    jobTitle: u.job_title,
    status: u.status as UserStatus,
    allBranchesAccess: u.all_branches_access,
    defaultBranchId: u.default_branch_id,
    lastLoginAt: u.last_login_at ? new Date(u.last_login_at) : null,
    createdAt: new Date(u.created_at),
    updatedAt: new Date(u.updated_at),
  };
}

export async function listUsers(
  ctx: AuthContext,
  filters: UserListFilters = {}
) {
  const scopedBranchIds = resolveScopedBranchIds(
    ctx,
    filters.branchId && filters.branchId !== "ALL" ? filters.branchId : undefined
  );

  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("users")
    .select(
      `
      *,
      default_branch:branches!users_default_branch_id_fkey ( id, code, name ),
      user_branches (
        branch_id,
        is_primary,
        is_active,
        created_at,
        branch:branches ( id, code, name, city )
      ),
      user_roles (
        role_id,
        role:roles ( id, code, name, scope )
      )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("status", { ascending: true })
    .order("created_at", { ascending: false });

  if (filters.status && filters.status !== "ALL") {
    query = query.eq("status", filters.status);
  }

  if (filters.search?.trim()) {
    const q = filters.search.trim();
    query = query.or(
      `first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%,employee_code.ilike.%${q}%,job_title.ilike.%${q}%`
    );
  }

  const [{ data: usersRaw, error }, { data: activeSessionsRaw }] =
    await Promise.all([
      query,
      supabase
        .from("user_sessions")
        .select("user_id")
        .is("revoked_at", null)
        .gt("expires_at", new Date().toISOString()),
    ]);

  if (error) {
    throw new Error(`Failed to list staff: ${error.message}`);
  }

  const sessionCountMap = new Map<string, number>();
  for (const s of activeSessionsRaw ?? []) {
    sessionCountMap.set(s.user_id, (sessionCountMap.get(s.user_id) ?? 0) + 1);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filtered = (usersRaw ?? []).filter((u: any) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const activeUbs = (u.user_branches ?? []).filter((ub: any) => ub.is_active);
    if (scopedBranchIds !== null) {
      const matchesBranch = activeUbs.some(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (ub: any) => scopedBranchIds.includes(ub.branch_id)
      );
      if (!matchesBranch) return false;
    }
    if (filters.roleId && filters.roleId !== "ALL") {
      const hasRole = (u.user_roles ?? []).some(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (ur: any) => ur.role_id === filters.roleId
      );
      if (!hasRole) return false;
    }
    return true;
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return filtered.map((u: any) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const activeBranches = (u.user_branches ?? []).filter((ub: any) => ub.is_active);
    const uniqueRoles = Array.from(
      new Map(
        (u.user_roles ?? [])
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .filter((ur: any) => ur.role)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((ur: any) => [ur.role.id, ur.role])
      ).values()
    ) as { id: string; code: string; name: string; scope: RoleScope }[];

    return {
      id: u.id,
      employeeCode: u.employee_code,
      email: u.email,
      firstName: u.first_name,
      lastName: u.last_name,
      fullName: `${u.first_name} ${u.last_name}`,
      phone: u.phone,
      jobTitle: u.job_title,
      status: u.status as UserStatus,
      allBranchesAccess: u.all_branches_access,
      defaultBranch: u.default_branch ?? null,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      branches: activeBranches.map((ub: any) => ({
        id: ub.branch.id,
        code: ub.branch.code,
        name: ub.branch.name,
        city: ub.branch.city,
        isPrimary: ub.is_primary,
      })),
      roles: uniqueRoles,
      activeSessionsCount: sessionCountMap.get(u.id) ?? 0,
      lastLoginAt: u.last_login_at ? new Date(u.last_login_at) : null,
      createdAt: new Date(u.created_at),
    };
  });
}

export async function getUserDetail(ctx: AuthContext, userId: string) {
  const supabase = createSupabaseAdminClient();
  const { data: user } = await supabase
    .from("users")
    .select(
      `
      *,
      default_branch:branches!users_default_branch_id_fkey ( id, code, name ),
      user_branches (
        branch_id,
        is_primary,
        is_active,
        branch:branches ( id, code, name, city )
      ),
      user_roles (
        role:roles ( id, code, name, scope )
      )
    `
    )
    .eq("id", userId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!user) {
    throw new NotFoundError("Staff account not found.");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const activeBranches = (user.user_branches ?? []).filter((ub: any) => ub.is_active);
  if (!ctx.allBranchesAccess && !ctx.isSuperAdmin && user.id !== ctx.userId) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sharesBranch = activeBranches.some((ub: any) =>
      canAccessBranch(ctx, ub.branch_id)
    );
    if (!sharesBranch) {
      throw new ForbiddenError(
        "You cannot view staff accounts outside your authorized branches."
      );
    }
  }

  const [{ data: sessions }, { data: loginHistory }] = await Promise.all([
    supabase
      .from("user_sessions")
      .select(
        `
        *,
        active_branch:branches ( id, code, name )
      `
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("login_history")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(15),
  ]);

  const now = new Date();
  return {
    id: user.id,
    employeeCode: user.employee_code,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    fullName: `${user.first_name} ${user.last_name}`,
    phone: user.phone,
    jobTitle: user.job_title,
    status: user.status as UserStatus,
    allBranchesAccess: user.all_branches_access,
    defaultBranch: user.default_branch ?? null,
    lastLoginAt: user.last_login_at ? new Date(user.last_login_at) : null,
    passwordChangedAt: user.password_changed_at
      ? new Date(user.password_changed_at)
      : null,
    createdAt: new Date(user.created_at),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    branches: activeBranches.map((ub: any) => ({
      id: ub.branch.id,
      code: ub.branch.code,
      name: ub.branch.name,
      city: ub.branch.city,
      isPrimary: ub.is_primary,
    })),
    roles: Array.from(
      new Map(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (user.user_roles ?? []).map((ur: any) => [ur.role.id, ur.role])
      ).values()
    ) as { id: string; code: string; name: string; scope: RoleScope }[],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sessions: (sessions ?? []).map((s: any) => ({
      id: s.id,
      activeBranch: s.active_branch ?? null,
      ipAddress: s.ip_address,
      userAgent: s.user_agent,
      createdAt: new Date(s.created_at),
      expiresAt: new Date(s.expires_at),
      revokedAt: s.revoked_at ? new Date(s.revoked_at) : null,
      isCurrent: s.id === ctx.sessionId,
      isActive: s.revoked_at === null && new Date(s.expires_at) > now,
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    loginHistory: (loginHistory ?? []).map((lh: any) => ({
      id: lh.id,
      email: lh.email,
      success: lh.success,
      failureReason: lh.failure_reason,
      ipAddress: lh.ip_address,
      userAgent: lh.user_agent,
      createdAt: new Date(lh.created_at),
    })),
  };
}

export async function createUser(
  ctx: AuthContext,
  input: CreateUserInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const normalizedEmail = input.email.toLowerCase();

  const { data: existingEmail } = await supabase
    .from("users")
    .select("id")
    .eq("email", normalizedEmail)
    .maybeSingle();
  if (existingEmail) {
    throw new ConflictError(
      `An account with email "${normalizedEmail}" already exists.`
    );
  }

  const { data: role } = await supabase
    .from("roles")
    .select("*")
    .eq("id", input.roleId)
    .eq("organization_id", ctx.organizationId)
    .eq("is_active", true)
    .maybeSingle();
  if (!role) {
    throw new ValidationError("Selected role is invalid or inactive.");
  }

  if (!ctx.isSuperAdmin) {
    if (role.code === "SUPER_ADMIN" || role.scope === "ORGANIZATION") {
      throw new ForbiddenError(
        "Only a Super Admin can assign organization-wide or Super Admin roles."
      );
    }
    if (input.allBranchesAccess) {
      throw new ForbiddenError(
        "Only a Super Admin can grant All Branches access."
      );
    }
    for (const branchId of input.branchIds) {
      if (!canAccessBranch(ctx, branchId)) {
        throw new ForbiddenError(
          "You cannot assign staff to branches you are not authorized to manage."
        );
      }
    }
  }

  const uniqueBranchIds = Array.from(new Set(input.branchIds));
  if (!uniqueBranchIds.includes(input.primaryBranchId)) {
    throw new ValidationError(
      "Primary branch must be included in assigned branches."
    );
  }

  const { data: validBranches } = await supabase
    .from("branches")
    .select("id")
    .in("id", uniqueBranchIds)
    .eq("organization_id", ctx.organizationId);

  if ((validBranches ?? []).length !== uniqueBranchIds.length) {
    throw new ValidationError("One or more selected branches do not exist.");
  }

  const passwordHash = await hashPassword(input.password);
  const effectiveAllBranches =
    role.code === "SUPER_ADMIN" ? true : input.allBranchesAccess;

  const employeeCode = await nextSequenceCode(
    ctx.organizationId,
    "EMPLOYEE",
    "EMP",
    4
  );

  const userId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const { data: created, error } = await supabase
    .from("users")
    .insert({
      id: userId,
      organization_id: ctx.organizationId,
      employee_code: employeeCode,
      email: normalizedEmail,
      password_hash: passwordHash,
      first_name: input.firstName,
      last_name: input.lastName,
      phone: input.phone || null,
      job_title: input.jobTitle || null,
      status: input.status,
      all_branches_access: effectiveAllBranches,
      default_branch_id: input.primaryBranchId,
      password_changed_at: nowIso,
    })
    .select()
    .single();

  if (error || !created) {
    throw new Error(`Failed to create staff user: ${error?.message}`);
  }

  await supabase.from("user_branches").insert(
    uniqueBranchIds.map((branchId) => ({
      id: crypto.randomUUID(),
      user_id: created.id,
      branch_id: branchId,
      is_primary: branchId === input.primaryBranchId,
      is_active: true,
      assigned_by_id: ctx.userId,
    }))
  );

  if (role.scope === "ORGANIZATION") {
    await supabase.from("user_roles").insert({
      id: crypto.randomUUID(),
      user_id: created.id,
      role_id: role.id,
      branch_id: null,
      assigned_by_id: ctx.userId,
    });
  } else {
    await supabase.from("user_roles").insert(
      uniqueBranchIds.map((branchId) => ({
        id: crypto.randomUUID(),
        user_id: created.id,
        role_id: role.id,
        branch_id: branchId,
        assigned_by_id: ctx.userId,
      }))
    );
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.primaryBranchId,
    actorUserId: ctx.userId,
    action: "USER_CREATED",
    entityType: "User",
    entityId: created.id,
    summary: `Created staff account ${created.first_name} ${created.last_name} (${employeeCode}) with role ${role.name}`,
    newValues: {
      employeeCode,
      email: normalizedEmail,
      role: role.code,
      status: created.status,
      branchIds: uniqueBranchIds,
      allBranchesAccess: effectiveAllBranches,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapUserRow(created);
}

export async function updateUser(
  ctx: AuthContext,
  userId: string,
  input: UpdateUserInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("users")
    .select(
      `
      *,
      user_branches ( branch_id, is_active ),
      user_roles ( role:roles ( id, code, name, scope ) )
    `
    )
    .eq("id", userId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Staff account not found.");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const activeUbs = (existing.user_branches ?? []).filter((ub: any) => ub.is_active);
  const targetIsSuperAdmin = (existing.user_roles ?? []).some(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (ur: any) => ur.role?.code === "SUPER_ADMIN"
  );

  if (!ctx.isSuperAdmin) {
    if (targetIsSuperAdmin) {
      throw new ForbiddenError(
        "Only a Super Admin can modify a Super Admin account."
      );
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sharesBranch = activeUbs.some((ub: any) =>
      canAccessBranch(ctx, ub.branch_id)
    );
    if (!sharesBranch) {
      throw new ForbiddenError(
        "You cannot modify staff accounts outside your authorized branches."
      );
    }
    if (input.allBranchesAccess === true) {
      throw new ForbiddenError(
        "Only a Super Admin can grant All Branches access."
      );
    }
  }

  if (userId === ctx.userId && input.status && input.status !== "ACTIVE") {
    throw new ValidationError(
      "You cannot deactivate or suspend your own active account."
    );
  }

  if (targetIsSuperAdmin && input.status && input.status !== "ACTIVE") {
    const { data: superAdminRows } = await supabase
      .from("user_roles")
      .select(
        "user_id, role:roles!inner(code), user:users!inner(organization_id, status)"
      )
      .eq("role.code", "SUPER_ADMIN")
      .eq("user.organization_id", ctx.organizationId)
      .eq("user.status", "ACTIVE");

    const activeSuperAdmins = new Set(
      (superAdminRows ?? []).map((r) => r.user_id)
    ).size;

    if (activeSuperAdmins <= 1) {
      throw new ValidationError(
        "Cannot deactivate the last active Super Admin account."
      );
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let newRole: any = existing.user_roles?.[0]?.role ?? null;
  if (input.roleId) {
    const { data: foundRole } = await supabase
      .from("roles")
      .select("*")
      .eq("id", input.roleId)
      .eq("organization_id", ctx.organizationId)
      .eq("is_active", true)
      .maybeSingle();

    if (!foundRole) {
      throw new ValidationError("Selected role is invalid or inactive.");
    }
    if (
      !ctx.isSuperAdmin &&
      (foundRole.code === "SUPER_ADMIN" || foundRole.scope === "ORGANIZATION")
    ) {
      throw new ForbiddenError(
        "Only a Super Admin can assign organization-wide or Super Admin roles."
      );
    }
    newRole = foundRole;
  }

  const targetBranchIds: string[] = input.branchIds
    ? Array.from(new Set(input.branchIds))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    : activeUbs.map((ub: any) => ub.branch_id);

  if (input.branchIds && !ctx.isSuperAdmin) {
    for (const branchId of targetBranchIds) {
      if (!canAccessBranch(ctx, branchId)) {
        throw new ForbiddenError(
          "You cannot assign branches you are not authorized to manage."
        );
      }
    }
  }

  const targetPrimaryBranchId =
    input.primaryBranchId ??
    (existing.default_branch_id &&
    targetBranchIds.includes(existing.default_branch_id)
      ? existing.default_branch_id
      : (targetBranchIds[0] ?? null));

  if (targetPrimaryBranchId && !targetBranchIds.includes(targetPrimaryBranchId)) {
    throw new ValidationError(
      "Primary branch must be one of the assigned branches."
    );
  }

  const newPasswordHash =
    input.resetPassword && input.resetPassword.length > 0
      ? await hashPassword(input.resetPassword)
      : undefined;

  const statusChanged =
    input.status !== undefined && input.status !== existing.status;
  const shouldRevokeSessions =
    (statusChanged && input.status !== "ACTIVE") || Boolean(newPasswordHash);

  const nowIso = new Date().toISOString();
  const updatePayload: Record<string, unknown> = { updated_at: nowIso };
  if (input.firstName !== undefined) updatePayload.first_name = input.firstName;
  if (input.lastName !== undefined) updatePayload.last_name = input.lastName;
  if (input.phone !== undefined) updatePayload.phone = input.phone || null;
  if (input.jobTitle !== undefined) updatePayload.job_title = input.jobTitle || null;
  if (input.status !== undefined) updatePayload.status = input.status;
  if (input.allBranchesAccess !== undefined) {
    updatePayload.all_branches_access = input.allBranchesAccess;
  }
  if (targetPrimaryBranchId !== undefined) {
    updatePayload.default_branch_id = targetPrimaryBranchId;
  }
  if (newPasswordHash) {
    updatePayload.password_hash = newPasswordHash;
    updatePayload.password_changed_at = nowIso;
  }

  const { data: updated, error } = await supabase
    .from("users")
    .update(updatePayload)
    .eq("id", userId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to update staff user: ${error?.message}`);
  }

  if (input.branchIds) {
    await supabase.from("user_branches").delete().eq("user_id", userId);
    if (targetBranchIds.length > 0) {
      await supabase.from("user_branches").insert(
        targetBranchIds.map((branchId) => ({
          id: crypto.randomUUID(),
          user_id: userId,
          branch_id: branchId,
          is_primary: branchId === targetPrimaryBranchId,
          is_active: true,
          assigned_by_id: ctx.userId,
        }))
      );
    }
  }

  if ((input.roleId || input.branchIds) && newRole) {
    await supabase.from("user_roles").delete().eq("user_id", userId);
    if (newRole.scope === "ORGANIZATION") {
      await supabase.from("user_roles").insert({
        id: crypto.randomUUID(),
        user_id: userId,
        role_id: newRole.id,
        branch_id: null,
        assigned_by_id: ctx.userId,
      });
    } else if (targetBranchIds.length > 0) {
      await supabase.from("user_roles").insert(
        targetBranchIds.map((branchId) => ({
          id: crypto.randomUUID(),
          user_id: userId,
          role_id: newRole.id,
          branch_id: branchId,
          assigned_by_id: ctx.userId,
        }))
      );
    }
  }

  let revokedCount = 0;
  if (shouldRevokeSessions) {
    const { data: revoked } = await supabase
      .from("user_sessions")
      .update({ revoked_at: nowIso })
      .eq("user_id", userId)
      .is("revoked_at", null)
      .select("id");
    revokedCount = revoked?.length ?? 0;
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: targetPrimaryBranchId,
    actorUserId: ctx.userId,
    action: statusChanged ? "USER_STATUS_CHANGED" : "USER_UPDATED",
    entityType: "User",
    entityId: updated.id,
    summary: statusChanged
      ? `Changed status of ${updated.first_name} ${updated.last_name} (${updated.employee_code}) from ${existing.status} to ${updated.status}`
      : `Updated staff account ${updated.first_name} ${updated.last_name} (${updated.employee_code})`,
    previousValues: {
      status: existing.status,
      jobTitle: existing.job_title,
      allBranchesAccess: existing.all_branches_access,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      branchIds: activeUbs.map((ub: any) => ub.branch_id),
      role: existing.user_roles?.[0]?.role?.code ?? null,
    },
    newValues: {
      status: updated.status,
      jobTitle: updated.job_title,
      allBranchesAccess: updated.all_branches_access,
      branchIds: targetBranchIds,
      role: newRole?.code ?? null,
      passwordReset: Boolean(newPasswordHash),
      revokedSessions: revokedCount,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapUserRow(updated);
}

export async function revokeSessionById(
  ctx: AuthContext,
  sessionId: string,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: session } = await supabase
    .from("user_sessions")
    .select(
      `
      *,
      user:users (
        id,
        organization_id,
        email,
        user_branches ( branch_id, is_active )
      )
    `
    )
    .eq("id", sessionId)
    .maybeSingle();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const user = session?.user as any;
  if (!session || !user || user.organization_id !== ctx.organizationId) {
    throw new NotFoundError("Session not found.");
  }

  const isOwnSession = session.user_id === ctx.userId;
  if (!isOwnSession && !ctx.isSuperAdmin && !ctx.allBranchesAccess) {
    const sharesBranch = (user.user_branches ?? []).some(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (ub: any) => ub.is_active && canAccessBranch(ctx, ub.branch_id)
    );
    if (!sharesBranch) {
      throw new ForbiddenError(
        "You cannot revoke sessions outside your authorized branches."
      );
    }
  }

  if (session.revoked_at) {
    return session;
  }

  const { data: updated } = await supabase
    .from("user_sessions")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", sessionId)
    .select()
    .single();

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: session.active_branch_id,
    actorUserId: ctx.userId,
    action: "SESSION_REVOKED",
    entityType: "UserSession",
    entityId: sessionId,
    summary: `Revoked active session for ${user.email}`,
    metadata: { targetUserId: session.user_id, isOwnSession },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return updated;
}

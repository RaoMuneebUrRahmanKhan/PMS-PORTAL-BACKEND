import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { recordAuditLog } from "@/lib/audit";
import { ForbiddenError } from "@/lib/errors";

export interface BranchSummary {
  id: string;
  code: string;
  name: string;
  city: string;
  isHeadquarters: boolean;
  isActive: boolean;
  isPrimary?: boolean;
}

export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  scope: "ORGANIZATION" | "BRANCH";
  branchId: string | null;
}

export interface AuthContext {
  userId: string;
  sessionId: string;
  sessionTokenId: string;
  organizationId: string;
  organizationName: string;
  currency: string;
  timezone: string;
  employeeCode: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  jobTitle: string | null;
  allBranchesAccess: boolean;
  isSuperAdmin: boolean;
  activeBranchId: string | null;
  authorizedBranches: BranchSummary[];
  roles: RoleSummary[];
  globalPermissions: string[];
  branchPermissions: Record<string, string[]>;
  effectivePermissions: string[];
}

export function canAccessBranch(
  ctx: Pick<AuthContext, "allBranchesAccess" | "isSuperAdmin" | "authorizedBranches">,
  branchId: string
): boolean {
  if (ctx.allBranchesAccess || ctx.isSuperAdmin) return true;
  return ctx.authorizedBranches.some((b) => b.id === branchId);
}

export function computeEffectivePermissions(
  ctx: Pick<
    AuthContext,
    | "allBranchesAccess"
    | "isSuperAdmin"
    | "authorizedBranches"
    | "activeBranchId"
    | "globalPermissions"
    | "branchPermissions"
  >,
  targetBranchId?: string | null
): string[] {
  const perms = new Set<string>(ctx.globalPermissions);

  if (targetBranchId) {
    if (!canAccessBranch(ctx, targetBranchId)) {
      return [];
    }
    for (const p of ctx.branchPermissions[targetBranchId] ?? []) {
      perms.add(p);
    }
    return Array.from(perms);
  }

  if (ctx.activeBranchId && canAccessBranch(ctx, ctx.activeBranchId)) {
    for (const p of ctx.branchPermissions[ctx.activeBranchId] ?? []) {
      perms.add(p);
    }
    return Array.from(perms);
  }

  for (const branch of ctx.authorizedBranches) {
    for (const p of ctx.branchPermissions[branch.id] ?? []) {
      perms.add(p);
    }
  }

  return Array.from(perms);
}

export function hasPermission(
  ctx: Pick<
    AuthContext,
    | "allBranchesAccess"
    | "isSuperAdmin"
    | "authorizedBranches"
    | "activeBranchId"
    | "globalPermissions"
    | "branchPermissions"
  >,
  permissionCode: string,
  targetBranchId?: string | null
): boolean {
  if (ctx.isSuperAdmin) return true;
  if (targetBranchId && !canAccessBranch(ctx, targetBranchId)) {
    return false;
  }
  const effective = computeEffectivePermissions(ctx, targetBranchId);
  return effective.includes(permissionCode);
}

export function hasAnyPermission(
  ctx: Pick<
    AuthContext,
    | "allBranchesAccess"
    | "isSuperAdmin"
    | "authorizedBranches"
    | "activeBranchId"
    | "globalPermissions"
    | "branchPermissions"
  >,
  permissionCodes: string[],
  targetBranchId?: string | null
): boolean {
  return permissionCodes.some((code) => hasPermission(ctx, code, targetBranchId));
}

export function resolveScopedBranchIds(
  ctx: Pick<
    AuthContext,
    "allBranchesAccess" | "isSuperAdmin" | "authorizedBranches" | "activeBranchId"
  >,
  requestedBranchId?: string | null
): string[] | null {
  if (requestedBranchId && requestedBranchId !== "ALL") {
    if (!canAccessBranch(ctx, requestedBranchId)) {
      throw new ForbiddenError("You are not authorized to access the requested branch.");
    }
    return [requestedBranchId];
  }

  if (requestedBranchId === "ALL") {
    if (ctx.allBranchesAccess || ctx.isSuperAdmin) {
      return null;
    }
    return ctx.authorizedBranches.map((b) => b.id);
  }

  if (ctx.activeBranchId) {
    if (!canAccessBranch(ctx, ctx.activeBranchId)) {
      throw new ForbiddenError("Active branch context is not authorized.");
    }
    return [ctx.activeBranchId];
  }

  if (ctx.allBranchesAccess || ctx.isSuperAdmin) {
    return null;
  }

  return ctx.authorizedBranches.map((b) => b.id);
}

export async function loadAuthContextBySessionToken(
  sessionTokenId: string
): Promise<AuthContext | null> {
  if (
    process.env.NODE_ENV === "development" &&
    (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) &&
    sessionTokenId === "dev-preview-session"
  ) {
    return {
      userId: "dev-admin-user",
      sessionId: "dev-preview-session-id",
      sessionTokenId: "dev-preview-session",
      organizationId: "dev-org-davinci",
      organizationName: "DaVinci Dental Clinics",
      currency: "PKR",
      timezone: "Asia/Karachi",
      employeeCode: "EMP-0001",
      email: "admin@davincidental.pk",
      firstName: "Ayesha",
      lastName: "DaVinci",
      fullName: "Dr. Ayesha DaVinci",
      jobTitle: "Clinical Director & Super Admin",
      allBranchesAccess: true,
      isSuperAdmin: true,
      activeBranchId: null,
      authorizedBranches: [
        {
          id: "dev-branch-gulberg",
          code: "DV-LHR-01",
          name: "Gulberg III HQ",
          city: "Lahore",
          isHeadquarters: true,
          isActive: true,
          isPrimary: true,
        },
        {
          id: "dev-branch-dha",
          code: "DV-LHR-02",
          name: "DHA Phase 6",
          city: "Lahore",
          isHeadquarters: false,
          isActive: true,
        },
        {
          id: "dev-branch-isb",
          code: "DV-ISB-01",
          name: "F-7 Markaz",
          city: "Islamabad",
          isHeadquarters: false,
          isActive: true,
        },
      ],
      roles: [
        {
          id: "dev-role-super-admin",
          code: "SUPER_ADMIN",
          name: "Super Admin",
          scope: "ORGANIZATION",
          branchId: null,
        },
      ],
      globalPermissions: [],
      branchPermissions: {},
      effectivePermissions: [],
    };
  }

  const supabase = createSupabaseAdminClient();

  const { data: userSession } = await supabase
    .from("user_sessions")
    .select(
      `
      id,
      token_id,
      active_branch_id,
      expires_at,
      revoked_at,
      user:users (
        id,
        organization_id,
        employee_code,
        email,
        first_name,
        last_name,
        job_title,
        status,
        all_branches_access,
        default_branch_id,
        organization:organizations (
          id,
          name,
          currency,
          timezone,
          is_active
        ),
        user_branches (
          is_primary,
          is_active,
          created_at,
          branch:branches (
            id,
            code,
            name,
            city,
            is_headquarters,
            is_active
          )
        ),
        user_roles (
          branch_id,
          role:roles (
            id,
            code,
            name,
            scope,
            is_active,
            role_permissions (
              permission:permissions (
                code
              )
            )
          )
        )
      )
    `
    )
    .eq("token_id", sessionTokenId)
    .maybeSingle();

  if (!userSession) return null;
  if (userSession.revoked_at !== null) return null;
  if (new Date(userSession.expires_at) <= new Date()) return null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const user = userSession.user as any;
  if (!user || user.status !== "ACTIVE" || !user.organization?.is_active) {
    return null;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const activeUserRoles = (user.user_roles ?? []).filter((ur: any) => ur.role?.is_active);
  const isSuperAdmin = activeUserRoles.some(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (ur: any) => ur.role.code === "SUPER_ADMIN" && ur.branch_id === null
  );
  const allBranchesAccess = Boolean(user.all_branches_access || isSuperAdmin);

  let authorizedBranches: BranchSummary[];
  if (allBranchesAccess) {
    const { data: orgBranches } = await supabase
      .from("branches")
      .select("id, code, name, city, is_headquarters, is_active")
      .eq("organization_id", user.organization_id)
      .order("is_headquarters", { ascending: false })
      .order("name", { ascending: true });

    authorizedBranches = (orgBranches ?? []).map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      city: b.city,
      isHeadquarters: b.is_headquarters,
      isActive: b.is_active,
      isPrimary: b.id === user.default_branch_id,
    }));
  } else {
    authorizedBranches = (user.user_branches ?? [])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((ub: any) => ub.is_active && ub.branch?.is_active)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((ub: any) => ({
        id: ub.branch.id,
        code: ub.branch.code,
        name: ub.branch.name,
        city: ub.branch.city,
        isHeadquarters: ub.branch.is_headquarters,
        isActive: ub.branch.is_active,
        isPrimary: ub.is_primary,
      }));
  }

  const globalPermSet = new Set<string>();
  const branchPermMap: Record<string, Set<string>> = {};

  for (const ur of activeUserRoles) {
    const permCodes: string[] = (ur.role.role_permissions ?? [])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((rp: any) => rp.permission?.code)
      .filter(Boolean);

    if (ur.branch_id === null) {
      for (const code of permCodes) globalPermSet.add(code);
    } else if (authorizedBranches.some((b) => b.id === ur.branch_id)) {
      if (!branchPermMap[ur.branch_id]) {
        branchPermMap[ur.branch_id] = new Set<string>();
      }
      for (const code of permCodes) branchPermMap[ur.branch_id].add(code);
    }
  }

  let activeBranchId: string | null = userSession.active_branch_id;
  if (activeBranchId && !authorizedBranches.some((b) => b.id === activeBranchId)) {
    activeBranchId = null;
  }
  if (!activeBranchId && !allBranchesAccess) {
    activeBranchId =
      authorizedBranches.find((b) => b.isPrimary)?.id ??
      authorizedBranches[0]?.id ??
      null;
  }

  const globalPermissions = Array.from(globalPermSet);
  const branchPermissions: Record<string, string[]> = {};
  for (const [bId, set] of Object.entries(branchPermMap)) {
    branchPermissions[bId] = Array.from(set);
  }

  const partialCtx = {
    allBranchesAccess,
    isSuperAdmin,
    authorizedBranches,
    activeBranchId,
    globalPermissions,
    branchPermissions,
  };

  return {
    userId: user.id,
    sessionId: userSession.id,
    sessionTokenId: userSession.token_id,
    organizationId: user.organization_id,
    organizationName: user.organization.name,
    currency: user.organization.currency,
    timezone: user.organization.timezone,
    employeeCode: user.employee_code,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    fullName: `${user.first_name} ${user.last_name}`,
    jobTitle: user.job_title,
    allBranchesAccess,
    isSuperAdmin,
    activeBranchId,
    authorizedBranches,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    roles: activeUserRoles.map((ur: any) => ({
      id: ur.role.id,
      code: ur.role.code,
      name: ur.role.name,
      scope: ur.role.scope,
      branchId: ur.branch_id,
    })),
    globalPermissions,
    branchPermissions,
    effectivePermissions: computeEffectivePermissions(partialCtx),
  };
}

export async function assertBranchAccess(
  ctx: AuthContext,
  branchId: string,
  auditOnDeny = true
): Promise<void> {
  if (!canAccessBranch(ctx, branchId)) {
    if (auditOnDeny) {
      await recordAuditLog({
        organizationId: ctx.organizationId,
        branchId: ctx.activeBranchId,
        actorUserId: ctx.userId,
        action: "ACCESS_DENIED",
        entityType: "Branch",
        entityId: branchId,
        summary: `Blocked cross-branch access attempt by ${ctx.email} to branch ${branchId}`,
        metadata: {
          attemptedBranchId: branchId,
          authorizedBranchIds: ctx.authorizedBranches.map((b) => b.id),
        },
      }).catch(() => {});
    }
    throw new ForbiddenError("You are not authorized to access records for this branch.");
  }
}

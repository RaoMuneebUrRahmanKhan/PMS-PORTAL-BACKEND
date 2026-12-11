import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { resolveScopedBranchIds, type AuthContext } from "@/lib/permissions";
import {
  DEFAULT_CLINIC_TIMEZONE,
  getDateKeyInTimeZone,
  getDayBoundsInTimeZone,
} from "@/modules/appointments/slots";

export async function getDashboardOverview(ctx: AuthContext) {
  if (
    process.env.NODE_ENV === "development" &&
    (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) &&
    ctx.sessionTokenId === "dev-preview-session"
  ) {
    return {
      scope: {
        mode: "CONSOLIDATED" as const,
        activeBranch: null,
        authorizedBranchCount: ctx.authorizedBranches.length,
      },
      kpis: {
        totalBranches: 3,
        activeBranches: 3,
        totalStaff: 24,
        activeStaff: 22,
        inactiveStaff: 2,
        activeSessions: 6,
        recentLoginsSuccess: 42,
        recentLoginsFailed: 1,
        rolesCount: 10,
        permissionsCount: 72,
        totalPatients: 486,
        activeDoctors: 9,
        todaysAppointments: 18,
      },
      branches: [
        {
          id: "dev-branch-gulberg",
          code: "DV-LHR-01",
          name: "Gulberg III HQ",
          city: "Lahore",
          type: "HQ",
          isHeadquarters: true,
          isActive: true,
          staffCount: 11,
          auditEventCount: 128,
        },
        {
          id: "dev-branch-dha",
          code: "DV-LHR-02",
          name: "DHA Phase 6",
          city: "Lahore",
          type: "CLINIC",
          isHeadquarters: false,
          isActive: true,
          staffCount: 7,
          auditEventCount: 74,
        },
        {
          id: "dev-branch-isb",
          code: "DV-ISB-01",
          name: "F-7 Markaz",
          city: "Islamabad",
          type: "CLINIC",
          isHeadquarters: false,
          isActive: true,
          staffCount: 6,
          auditEventCount: 53,
        },
      ],
      staffByRole: [
        { role: "Dentist", count: 9 },
        { role: "Dental Assistant", count: 6 },
        { role: "Receptionist", count: 4 },
        { role: "Branch Admin", count: 3 },
        { role: "Super Admin", count: 2 },
      ],
      recentAuditLogs: [
        {
          id: "dev-audit-1",
          action: "PREVIEW_SESSION",
          entityType: "Session",
          entityId: "dev-preview-session-id",
          summary: "Signed in to DaVinci UI preview mode (no Supabase DB connected yet)",
          createdAt: new Date(),
          actor: {
            id: "dev-admin-user",
            firstName: "Ayesha",
            lastName: "DaVinci",
            employeeCode: "EMP-0001",
          },
          branch: { id: "dev-branch-gulberg", code: "DV-LHR-01", name: "Gulberg III HQ" },
        },
      ],
    };
  }

  const scopedBranchIds = resolveScopedBranchIds(ctx);
  const supabase = createSupabaseAdminClient();
  const now = new Date();
  const sevenDaysAgoIso = new Date(
    now.getTime() - 7 * 24 * 60 * 60 * 1000
  ).toISOString();

  const tz = ctx.timezone || DEFAULT_CLINIC_TIMEZONE;
  const todayStr = getDateKeyInTimeZone(now, tz);
  const { dayStart, dayEnd } = getDayBoundsInTimeZone(todayStr, tz);

  let branchQuery = supabase
    .from("branches")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .order("is_headquarters", { ascending: false })
    .order("name", { ascending: true });

  if (scopedBranchIds !== null) {
    if (scopedBranchIds.length > 0) {
      branchQuery = branchQuery.in("id", scopedBranchIds);
    }
  }

  let scopedUserIds: string[] | null = null;
  if (scopedBranchIds !== null && scopedBranchIds.length > 0) {
    const { data: ubRows } = await supabase
      .from("user_branches")
      .select("user_id")
      .in("branch_id", scopedBranchIds)
      .eq("is_active", true);
    scopedUserIds = Array.from(new Set((ubRows ?? []).map((r) => r.user_id)));
  } else if (scopedBranchIds !== null) {
    scopedUserIds = [];
  }

  const userCountQuery = (statusFilter?: "ACTIVE" | "INACTIVE") => {
    let q = supabase
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId);
    if (scopedUserIds !== null) {
      if (scopedUserIds.length === 0) return Promise.resolve({ count: 0 });
      q = q.in("id", scopedUserIds);
    }
    if (statusFilter === "ACTIVE") q = q.eq("status", "ACTIVE");
    if (statusFilter === "INACTIVE") q = q.neq("status", "ACTIVE");
    return q;
  };

  let auditQuery = supabase
    .from("audit_logs")
    .select(
      `
      *,
      actor:users ( id, first_name, last_name, employee_code ),
      branch:branches ( id, code, name )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .limit(8);

  if (scopedBranchIds !== null && scopedBranchIds.length > 0) {
    auditQuery = auditQuery.in("branch_id", scopedBranchIds);
  }

  let aptQuery = supabase
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", ctx.organizationId)
    .not("status", "in", '("CANCELLED","NO_SHOW")')
    .gte("scheduled_start", dayStart.toISOString())
    .lte("scheduled_start", dayEnd.toISOString());

  if (scopedBranchIds !== null && scopedBranchIds.length > 0) {
    aptQuery = aptQuery.in("branch_id", scopedBranchIds);
  }

  const [
    { data: branchesRaw },
    { count: totalStaff },
    { count: activeStaff },
    { count: inactiveStaff },
    { count: activeSessions },
    { count: recentLoginsSuccess },
    { count: recentLoginsFailed },
    { count: rolesCount },
    { count: permissionsCount },
    { data: recentAuditRaw },
    { data: roleDistRaw },
    { count: totalPatients },
    { data: doctorsRaw },
    { count: todaysAppointments },
  ] = await Promise.all([
    scopedBranchIds !== null && scopedBranchIds.length === 0
      ? Promise.resolve({ data: [] })
      : branchQuery,
    userCountQuery(),
    userCountQuery("ACTIVE"),
    userCountQuery("INACTIVE"),
    supabase
      .from("user_sessions")
      .select("id", { count: "exact", head: true })
      .is("revoked_at", null)
      .gt("expires_at", now.toISOString()),
    supabase
      .from("login_history")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId)
      .eq("success", true)
      .gte("created_at", sevenDaysAgoIso),
    supabase
      .from("login_history")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId)
      .eq("success", false)
      .gte("created_at", sevenDaysAgoIso),
    supabase
      .from("roles")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId)
      .eq("is_active", true),
    supabase.from("permissions").select("id", { count: "exact", head: true }),
    scopedBranchIds !== null && scopedBranchIds.length === 0
      ? Promise.resolve({ data: [] })
      : auditQuery,
    supabase
      .from("user_roles")
      .select("user_id, branch_id, role:roles ( code, name )"),
    supabase
      .from("patients")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId)
      .eq("status", "ACTIVE"),
    supabase
      .from("doctors")
      .select("id, doctor_branches ( branch_id, is_active )")
      .eq("organization_id", ctx.organizationId)
      .eq("status", "ACTIVE"),
    scopedBranchIds !== null && scopedBranchIds.length === 0
      ? Promise.resolve({ count: 0 })
      : aptQuery,
  ]);

  const branches = branchesRaw ?? [];
  const branchIds = branches.map((b) => b.id);

  const [{ data: ubCounts }, { data: auditCounts }] = await Promise.all([
    branchIds.length > 0
      ? supabase
          .from("user_branches")
          .select("branch_id")
          .in("branch_id", branchIds)
          .eq("is_active", true)
      : Promise.resolve({ data: [] }),
    branchIds.length > 0
      ? supabase.from("audit_logs").select("branch_id").in("branch_id", branchIds)
      : Promise.resolve({ data: [] }),
  ]);

  const staffCountMap = new Map<string, number>();
  for (const row of ubCounts ?? []) {
    staffCountMap.set(row.branch_id, (staffCountMap.get(row.branch_id) ?? 0) + 1);
  }
  const auditCountMap = new Map<string, number>();
  for (const row of auditCounts ?? []) {
    if (row.branch_id) {
      auditCountMap.set(
        row.branch_id,
        (auditCountMap.get(row.branch_id) ?? 0) + 1
      );
    }
  }

  const activeDoctors = (doctorsRaw ?? []).filter((d) => {
    if (scopedBranchIds === null) return true;
    return (d.doctor_branches ?? []).some(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (db: any) => db.is_active && scopedBranchIds.includes(db.branch_id)
    );
  }).length;

  const roleUserSets = new Map<string, { role: string; users: Set<string> }>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const ur of (roleDistRaw ?? []) as any[]) {
    if (!ur.role) continue;
    if (
      scopedUserIds !== null &&
      !scopedUserIds.includes(ur.user_id)
    ) {
      continue;
    }
    if (
      scopedBranchIds !== null &&
      ur.branch_id !== null &&
      !scopedBranchIds.includes(ur.branch_id)
    ) {
      continue;
    }
    const existing = roleUserSets.get(ur.role.code) ?? {
      role: ur.role.name,
      users: new Set<string>(),
    };
    existing.users.add(ur.user_id);
    roleUserSets.set(ur.role.code, existing);
  }

  const staffByRole = Array.from(roleUserSets.values())
    .map((entry) => ({ role: entry.role, count: entry.users.size }))
    .sort((a, b) => b.count - a.count);

  const activeBranch = ctx.activeBranchId
    ? (ctx.authorizedBranches.find((b) => b.id === ctx.activeBranchId) ?? null)
    : null;

  return {
    scope: {
      mode: activeBranch ? "BRANCH" : "CONSOLIDATED",
      activeBranch,
      authorizedBranchCount: ctx.authorizedBranches.length,
    },
    kpis: {
      totalBranches: branches.length,
      activeBranches: branches.filter((b) => b.is_active).length,
      totalStaff: totalStaff ?? 0,
      activeStaff: activeStaff ?? 0,
      inactiveStaff: inactiveStaff ?? 0,
      activeSessions: activeSessions ?? 0,
      recentLoginsSuccess: recentLoginsSuccess ?? 0,
      recentLoginsFailed: recentLoginsFailed ?? 0,
      rolesCount: rolesCount ?? 0,
      permissionsCount: permissionsCount ?? 0,
      totalPatients: totalPatients ?? 0,
      activeDoctors,
      todaysAppointments: todaysAppointments ?? 0,
    },
    branches: branches.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      city: b.city,
      type: b.type,
      isHeadquarters: b.is_headquarters,
      isActive: b.is_active,
      staffCount: staffCountMap.get(b.id) ?? 0,
      auditEventCount: auditCountMap.get(b.id) ?? 0,
    })),
    staffByRole,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recentAuditLogs: (recentAuditRaw ?? []).map((l: any) => ({
      id: l.id,
      action: l.action,
      entityType: l.entity_type,
      entityId: l.entity_id,
      summary: l.summary,
      createdAt: new Date(l.created_at),
      actor: l.actor
        ? {
            id: l.actor.id,
            firstName: l.actor.first_name,
            lastName: l.actor.last_name,
            employeeCode: l.actor.employee_code,
          }
        : null,
      branch: l.branch
        ? { id: l.branch.id, code: l.branch.code, name: l.branch.name }
        : null,
    })),
  };
}

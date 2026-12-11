import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { resolveScopedBranchIds, type AuthContext } from "@/lib/permissions";
import { escapeCsvCell } from "@/lib/utils";

export interface AuditLogFilters {
  search?: string;
  action?: string;
  entityType?: string;
  branchId?: string;
  page?: number;
  pageSize?: number;
}

export async function listAuditLogs(
  ctx: AuthContext,
  filters: AuditLogFilters = {}
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize ?? 25));
  const scopedIds = resolveScopedBranchIds(
    ctx,
    filters.branchId && filters.branchId !== "ALL" ? filters.branchId : undefined
  );

  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("audit_logs")
    .select(
      `
      *,
      actor:users ( id, employee_code, first_name, last_name, email ),
      branch:branches ( id, code, name )
    `,
      { count: "exact" }
    )
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (scopedIds !== null) {
    if (scopedIds.length === 0) {
      return {
        items: [],
        total: 0,
        page,
        pageSize,
        totalPages: 1,
        availableActions: [],
        availableEntityTypes: [],
      };
    }
    query = query.in("branch_id", scopedIds);
  }

  if (filters.action && filters.action !== "ALL") {
    query = query.eq("action", filters.action);
  }
  if (filters.entityType && filters.entityType !== "ALL") {
    query = query.eq("entity_type", filters.entityType);
  }
  if (filters.search?.trim()) {
    const q = filters.search.trim();
    query = query.or(
      `summary.ilike.%${q}%,action.ilike.%${q}%,entity_type.ilike.%${q}%`
    );
  }

  const [{ data: rows, count }, { data: metaRows }] = await Promise.all([
    query,
    supabase
      .from("audit_logs")
      .select("action, entity_type")
      .eq("organization_id", ctx.organizationId)
      .limit(500),
  ]);

  const availableActions = Array.from(
    new Set((metaRows ?? []).map((r) => r.action))
  ).sort();
  const availableEntityTypes = Array.from(
    new Set((metaRows ?? []).map((r) => r.entity_type))
  ).sort();

  const total = count ?? 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items = (rows ?? []).map((l: any) => ({
    id: l.id,
    organizationId: l.organization_id,
    branchId: l.branch_id,
    actorUserId: l.actor_user_id,
    action: l.action,
    entityType: l.entity_type,
    entityId: l.entity_id,
    summary: l.summary,
    previousValues: l.previous_values,
    newValues: l.new_values,
    metadata: l.metadata,
    ipAddress: l.ip_address,
    userAgent: l.user_agent,
    createdAt: new Date(l.created_at),
    actor: l.actor
      ? {
          id: l.actor.id,
          employeeCode: l.actor.employee_code,
          firstName: l.actor.first_name,
          lastName: l.actor.last_name,
          email: l.actor.email,
        }
      : null,
    branch: l.branch
      ? { id: l.branch.id, code: l.branch.code, name: l.branch.name }
      : null,
  }));

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    availableActions,
    availableEntityTypes,
  };
}

export async function listLoginHistory(
  ctx: AuthContext,
  filters: {
    search?: string;
    status?: "ALL" | "SUCCESS" | "FAILED";
    limit?: number;
  } = {}
) {
  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("login_history")
    .select(
      `
      *,
      user:users ( id, employee_code, first_name, last_name )
    `
    )
    .order("created_at", { ascending: false })
    .limit(Math.min(100, filters.limit ?? 50));

  if (ctx.isSuperAdmin) {
    query = query.or(
      `organization_id.eq.${ctx.organizationId},organization_id.is.null`
    );
  } else {
    query = query.eq("organization_id", ctx.organizationId);
  }

  if (filters.status === "SUCCESS") query = query.eq("success", true);
  if (filters.status === "FAILED") query = query.eq("success", false);
  if (filters.search?.trim()) {
    query = query.ilike("email", `%${filters.search.trim()}%`);
  }

  const { data } = await query;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((row: any) => ({
    id: row.id,
    organizationId: row.organization_id,
    userId: row.user_id,
    email: row.email,
    success: row.success,
    failureReason: row.failure_reason,
    ipAddress: row.ip_address,
    userAgent: row.user_agent,
    createdAt: new Date(row.created_at),
    user: row.user
      ? {
          id: row.user.id,
          employeeCode: row.user.employee_code,
          firstName: row.user.first_name,
          lastName: row.user.last_name,
        }
      : null,
  }));
}

export async function exportAuditLogsCsv(
  ctx: AuthContext,
  filters: AuditLogFilters = {}
): Promise<string> {
  const result = await listAuditLogs(ctx, {
    ...filters,
    page: 1,
    pageSize: 1000,
  });

  const headers = [
    "Timestamp",
    "Action",
    "Entity Type",
    "Entity ID",
    "Summary",
    "Actor Name",
    "Actor Email",
    "Branch Code",
    "IP Address",
  ];

  const rows = result.items.map((l) => [
    l.createdAt.toISOString(),
    l.action,
    l.entityType,
    l.entityId ?? "",
    l.summary,
    l.actor ? `${l.actor.firstName} ${l.actor.lastName}` : "System",
    l.actor?.email ?? "",
    l.branch?.code ?? "ORG",
    l.ipAddress ?? "",
  ]);

  return [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ].join("\n");
}

import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { recordAuditLog, type RequestMeta } from "@/lib/audit";
import {
  assertBranchAccess,
  resolveScopedBranchIds,
  type AuthContext,
} from "@/lib/permissions-core";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import type { BranchType } from "@/types/enums";
import type { CreateBranchInput, UpdateBranchInput } from "./schemas";

export interface BranchListFilters {
  search?: string;
  city?: string;
  status?: "ALL" | "ACTIVE" | "INACTIVE";
  type?: "ALL" | BranchType;
  respectActiveBranch?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapBranchRow(b: any) {
  return {
    id: b.id,
    organizationId: b.organization_id,
    code: b.code,
    name: b.name,
    type: b.type as BranchType,
    phone: b.phone,
    email: b.email,
    address: b.address,
    city: b.city,
    state: b.state,
    postalCode: b.postal_code,
    country: b.country,
    timezone: b.timezone,
    operatingHours: b.operating_hours,
    isHeadquarters: b.is_headquarters,
    isActive: b.is_active,
    createdAt: new Date(b.created_at),
    updatedAt: new Date(b.updated_at),
  };
}

export async function listBranches(
  ctx: AuthContext,
  filters: BranchListFilters = {}
) {
  const scopedIds = filters.respectActiveBranch
    ? resolveScopedBranchIds(ctx)
    : ctx.allBranchesAccess || ctx.isSuperAdmin
      ? null
      : ctx.authorizedBranches.map((b) => b.id);

  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("branches")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .order("is_headquarters", { ascending: false })
    .order("is_active", { ascending: false })
    .order("name", { ascending: true });

  if (scopedIds !== null) {
    if (scopedIds.length === 0) return [];
    query = query.in("id", scopedIds);
  }

  if (filters.status === "ACTIVE") query = query.eq("is_active", true);
  if (filters.status === "INACTIVE") query = query.eq("is_active", false);
  if (filters.type && filters.type !== "ALL") query = query.eq("type", filters.type);
  if (filters.city && filters.city !== "ALL") {
    query = query.ilike("city", filters.city);
  }
  if (filters.search?.trim()) {
    const q = filters.search.trim();
    query = query.or(
      `name.ilike.%${q}%,code.ilike.%${q}%,city.ilike.%${q}%,address.ilike.%${q}%`
    );
  }

  const { data: branches, error } = await query;
  if (error) {
    throw new Error(`Failed to list branches: ${error.message}`);
  }

  const branchIds = (branches ?? []).map((b) => b.id);
  const [staffLinks, auditRows] = await Promise.all([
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
  for (const row of staffLinks.data ?? []) {
    staffCountMap.set(
      row.branch_id,
      (staffCountMap.get(row.branch_id) ?? 0) + 1
    );
  }

  const auditCountMap = new Map<string, number>();
  for (const row of auditRows.data ?? []) {
    if (row.branch_id) {
      auditCountMap.set(
        row.branch_id,
        (auditCountMap.get(row.branch_id) ?? 0) + 1
      );
    }
  }

  return (branches ?? []).map((b) => ({
    ...mapBranchRow(b),
    staffCount: staffCountMap.get(b.id) ?? 0,
    auditEventCount: auditCountMap.get(b.id) ?? 0,
  }));
}

export async function getBranchById(ctx: AuthContext, branchId: string) {
  await assertBranchAccess(ctx, branchId);
  const supabase = createSupabaseAdminClient();

  const { data: branch } = await supabase
    .from("branches")
    .select("*")
    .eq("id", branchId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!branch) {
    throw new NotFoundError("Branch not found.");
  }

  const [{ data: userBranches }, { data: auditLogs }] = await Promise.all([
    supabase
      .from("user_branches")
      .select(
        `
        id,
        is_primary,
        is_active,
        created_at,
        user:users (
          id,
          employee_code,
          first_name,
          last_name,
          email,
          job_title,
          status,
          user_roles (
            role:roles ( id, code, name )
          )
        )
      `
      )
      .eq("branch_id", branchId)
      .eq("is_active", true)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase
      .from("audit_logs")
      .select(
        `
        id,
        action,
        entity_type,
        entity_id,
        summary,
        created_at,
        actor:users ( id, first_name, last_name, email )
      `
      )
      .eq("branch_id", branchId)
      .order("created_at", { ascending: false })
      .limit(15),
  ]);

  return {
    ...mapBranchRow(branch),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    userBranches: ((userBranches ?? []) as any[])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((ub: any) => Boolean(ub.user))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((ub: any) => ({
        id: String(ub.id),
        isPrimary: Boolean(ub.is_primary),
        isActive: Boolean(ub.is_active),
        user: {
          id: String(ub.user.id),
          employeeCode: String(ub.user.employee_code),
          firstName: String(ub.user.first_name),
          lastName: String(ub.user.last_name),
          email: String(ub.user.email),
          jobTitle: (ub.user.job_title ?? null) as string | null,
          status: String(ub.user.status),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          userRoles: ((ub.user.user_roles ?? []) as any[]).map((ur: any) => ({
            role: ur.role as { id: string; code: string; name: string },
          })),
        },
      })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    auditLogs: (auditLogs ?? []).map((l: any) => ({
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
            email: l.actor.email,
          }
        : null,
    })),
  };
}

export async function createBranch(
  ctx: AuthContext,
  input: CreateBranchInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("branches")
    .select("id")
    .eq("organization_id", ctx.organizationId)
    .eq("code", input.code)
    .maybeSingle();

  if (existing) {
    throw new ConflictError(`Branch code "${input.code}" is already in use.`);
  }

  if (input.isHeadquarters) {
    await supabase
      .from("branches")
      .update({ is_headquarters: false })
      .eq("organization_id", ctx.organizationId)
      .eq("is_headquarters", true);
  }

  const { data: created, error } = await supabase
    .from("branches")
    .insert({
      id: crypto.randomUUID(),
      organization_id: ctx.organizationId,
      code: input.code,
      name: input.name,
      type: input.type,
      phone: input.phone || null,
      email: input.email || null,
      address: input.address,
      city: input.city,
      state: input.state || null,
      postal_code: input.postalCode || null,
      country: input.country,
      timezone: input.timezone,
      operating_hours: input.operatingHours ?? null,
      is_headquarters: input.isHeadquarters,
      is_active: input.isActive,
    })
    .select()
    .single();

  if (error || !created) {
    throw new Error(`Failed to create branch: ${error?.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: created.id,
    actorUserId: ctx.userId,
    action: "BRANCH_CREATED",
    entityType: "Branch",
    entityId: created.id,
    summary: `Created branch ${created.name} (${created.code}) in ${created.city}`,
    newValues: {
      code: created.code,
      name: created.name,
      type: created.type,
      city: created.city,
      isHeadquarters: created.is_headquarters,
      isActive: created.is_active,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapBranchRow(created);
}

export async function updateBranch(
  ctx: AuthContext,
  branchId: string,
  input: UpdateBranchInput,
  meta: RequestMeta
) {
  await assertBranchAccess(ctx, branchId);
  const supabase = createSupabaseAdminClient();

  const { data: existing } = await supabase
    .from("branches")
    .select("*")
    .eq("id", branchId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Branch not found.");
  }

  if (input.code && input.code !== existing.code) {
    const { data: duplicate } = await supabase
      .from("branches")
      .select("id")
      .eq("organization_id", ctx.organizationId)
      .eq("code", input.code)
      .maybeSingle();

    if (duplicate) {
      throw new ConflictError(`Branch code "${input.code}" is already in use.`);
    }
  }

  if (input.isActive === false && existing.is_headquarters) {
    throw new ValidationError(
      "Cannot deactivate the Headquarters branch. Assign another headquarters branch first."
    );
  }

  if (input.isActive === false) {
    const { count: activeCount } = await supabase
      .from("branches")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId)
      .eq("is_active", true);

    if ((activeCount ?? 0) <= 1) {
      throw new ValidationError(
        "At least one active branch must remain in the organization."
      );
    }
  }

  if (input.isHeadquarters === true && !existing.is_headquarters) {
    await supabase
      .from("branches")
      .update({ is_headquarters: false })
      .eq("organization_id", ctx.organizationId)
      .eq("is_headquarters", true)
      .neq("id", branchId);
  }

  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (input.code !== undefined) updatePayload.code = input.code;
  if (input.name !== undefined) updatePayload.name = input.name;
  if (input.type !== undefined) updatePayload.type = input.type;
  if (input.phone !== undefined) updatePayload.phone = input.phone || null;
  if (input.email !== undefined) updatePayload.email = input.email || null;
  if (input.address !== undefined) updatePayload.address = input.address;
  if (input.city !== undefined) updatePayload.city = input.city;
  if (input.state !== undefined) updatePayload.state = input.state || null;
  if (input.postalCode !== undefined) updatePayload.postal_code = input.postalCode || null;
  if (input.country !== undefined) updatePayload.country = input.country;
  if (input.timezone !== undefined) updatePayload.timezone = input.timezone;
  if (input.operatingHours !== undefined) updatePayload.operating_hours = input.operatingHours;
  if (input.isHeadquarters !== undefined) updatePayload.is_headquarters = input.isHeadquarters;
  if (input.isActive !== undefined) updatePayload.is_active = input.isActive;

  const { data: updated, error } = await supabase
    .from("branches")
    .update(updatePayload)
    .eq("id", branchId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to update branch: ${error?.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: updated.id,
    actorUserId: ctx.userId,
    action:
      input.isActive !== undefined && input.isActive !== existing.is_active
        ? "BRANCH_STATUS_CHANGED"
        : "BRANCH_UPDATED",
    entityType: "Branch",
    entityId: updated.id,
    summary: `Updated branch ${updated.name} (${updated.code})`,
    previousValues: {
      code: existing.code,
      name: existing.name,
      type: existing.type,
      city: existing.city,
      isHeadquarters: existing.is_headquarters,
      isActive: existing.is_active,
    },
    newValues: {
      code: updated.code,
      name: updated.name,
      type: updated.type,
      city: updated.city,
      isHeadquarters: updated.is_headquarters,
      isActive: updated.is_active,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapBranchRow(updated);
}

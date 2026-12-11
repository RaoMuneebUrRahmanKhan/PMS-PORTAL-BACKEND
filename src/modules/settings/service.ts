import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { hashPassword, verifyPassword } from "@/lib/password";
import { recordAuditLog, type RequestMeta } from "@/lib/audit";
import type { AuthContext } from "@/lib/permissions";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { ToothNumberingSystem } from "@/types/enums";
import type { ChangePasswordInput, UpdateOrganizationInput } from "./schemas";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapOrg(o: any) {
  return {
    id: o.id,
    name: o.name,
    slug: o.slug,
    code: o.code,
    currency: o.currency,
    timezone: o.timezone,
    toothNumberingSystem: o.tooth_numbering_system as ToothNumberingSystem,
    phone: o.phone,
    email: o.email,
    website: o.website,
    address: o.address,
    isActive: o.is_active,
    createdAt: new Date(o.created_at),
    updatedAt: new Date(o.updated_at),
  };
}

export async function getSettingsOverview(ctx: AuthContext) {
  const supabase = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const [{ data: org }, { data: mySessions }, { data: sequenceCounters }] =
    await Promise.all([
      supabase
        .from("organizations")
        .select("*")
        .eq("id", ctx.organizationId)
        .maybeSingle(),
      supabase
        .from("user_sessions")
        .select(
          `
          *,
          active_branch:branches ( id, code, name )
        `
        )
        .eq("user_id", ctx.userId)
        .is("revoked_at", null)
        .gt("expires_at", nowIso)
        .order("created_at", { ascending: false }),
      supabase
        .from("sequence_counters")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .order("key", { ascending: true }),
    ]);

  if (!org) {
    throw new NotFoundError("Organization not found.");
  }

  return {
    organization: mapOrg(org),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sequenceCounters: (sequenceCounters ?? []).map((sc: any) => ({
      id: sc.id,
      organizationId: sc.organization_id,
      key: sc.key,
      prefix: sc.prefix,
      currentValue: sc.current_value,
      padding: sc.padding,
      updatedAt: new Date(sc.updated_at),
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mySessions: (mySessions ?? []).map((s: any) => ({
      id: s.id,
      activeBranch: s.active_branch,
      ipAddress: s.ip_address,
      userAgent: s.user_agent,
      createdAt: new Date(s.created_at),
      expiresAt: new Date(s.expires_at),
      isCurrent: s.id === ctx.sessionId,
    })),
  };
}

export async function updateOrganizationSettings(
  ctx: AuthContext,
  input: UpdateOrganizationInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("organizations")
    .select("*")
    .eq("id", ctx.organizationId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Organization not found.");
  }

  const { data: updated, error } = await supabase
    .from("organizations")
    .update({
      name: input.name,
      currency: input.currency,
      timezone: input.timezone,
      tooth_numbering_system: input.toothNumberingSystem,
      phone: input.phone || null,
      email: input.email || null,
      website: input.website || null,
      address: input.address || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", ctx.organizationId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to update organization settings: ${error?.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: null,
    actorUserId: ctx.userId,
    action: "ORG_SETTINGS_UPDATED",
    entityType: "Organization",
    entityId: updated.id,
    summary: `Updated organization configuration for ${updated.name}`,
    previousValues: {
      name: existing.name,
      currency: existing.currency,
      timezone: existing.timezone,
      toothNumberingSystem: existing.tooth_numbering_system,
    },
    newValues: {
      name: updated.name,
      currency: updated.currency,
      timezone: updated.timezone,
      toothNumberingSystem: updated.tooth_numbering_system,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapOrg(updated);
}

export async function changeOwnPassword(
  ctx: AuthContext,
  input: ChangePasswordInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: user } = await supabase
    .from("users")
    .select("id, password_hash")
    .eq("id", ctx.userId)
    .maybeSingle();

  if (!user) throw new NotFoundError("User not found.");

  const valid = await verifyPassword(input.currentPassword, user.password_hash);
  if (!valid) {
    throw new ValidationError("Current password is incorrect.");
  }

  const newHash = await hashPassword(input.newPassword);
  const nowIso = new Date().toISOString();

  await supabase
    .from("users")
    .update({
      password_hash: newHash,
      password_changed_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", ctx.userId);

  let revokedOthers = 0;
  if (input.revokeOtherSessions) {
    const { data: revoked } = await supabase
      .from("user_sessions")
      .update({ revoked_at: nowIso })
      .eq("user_id", ctx.userId)
      .neq("id", ctx.sessionId)
      .is("revoked_at", null)
      .select("id");
    revokedOthers = revoked?.length ?? 0;
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: ctx.activeBranchId,
    actorUserId: ctx.userId,
    action: "PASSWORD_CHANGED",
    entityType: "User",
    entityId: ctx.userId,
    summary: `${ctx.fullName} changed their account password`,
    metadata: { revokedOtherSessions: revokedOthers },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
}

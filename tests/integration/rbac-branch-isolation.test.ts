import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { loadAuthContextBySessionToken } from "@/lib/permissions-core";
import { ForbiddenError } from "@/lib/errors";
import { getBranchById, listBranches } from "@/modules/branches/service";
import { createUser, listUsers, updateUser } from "@/modules/users/service";

const createdSessionIds: string[] = [];
const createdUserIds: string[] = [];

async function createTestSessionForEmail(email: string) {
  const supabase = createSupabaseAdminClient();
  const { data: user } = await supabase
    .from("users")
    .select("*")
    .eq("email", email)
    .single();
  if (!user) throw new Error(`User not found: ${email}`);

  const tokenId = `test-session-${crypto.randomUUID()}`;
  const { data: session } = await supabase
    .from("user_sessions")
    .insert({
      id: crypto.randomUUID(),
      user_id: user.id,
      token_id: tokenId,
      active_branch_id: user.all_branches_access ? null : user.default_branch_id,
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    })
    .select()
    .single();
  if (!session) throw new Error("Failed to create test session");

  createdSessionIds.push(session.id);
  const ctx = await loadAuthContextBySessionToken(tokenId);
  if (!ctx) throw new Error(`Failed to load AuthContext for ${email}`);
  return { session: { ...session, tokenId: session.token_id }, ctx };
}

describe("PostgreSQL Integration: Multi-Branch Isolation, RBAC & Session Revocation", () => {
  let gulbergBranchId: string;
  let dhaBranchId: string;
  let dentistRoleId: string;
  let superAdminRoleId: string;

  beforeAll(async () => {
    const supabase = createSupabaseAdminClient();
    const [{ data: gulberg }, { data: dha }, { data: dentistRole }, { data: superRole }] =
      await Promise.all([
        supabase.from("branches").select("id").eq("code", "DV-LHR-01").single(),
        supabase.from("branches").select("id").eq("code", "DV-LHR-02").single(),
        supabase.from("roles").select("id").eq("code", "DENTIST").single(),
        supabase.from("roles").select("id").eq("code", "SUPER_ADMIN").single(),
      ]);

    if (!gulberg || !dha || !dentistRole || !superRole) {
      throw new Error("Required seed records not found");
    }

    gulbergBranchId = gulberg.id;
    dhaBranchId = dha.id;
    dentistRoleId = dentistRole.id;
    superAdminRoleId = superRole.id;
  });

  afterAll(async () => {
    const supabase = createSupabaseAdminClient();
    if (createdUserIds.length > 0) {
      await supabase.from("audit_logs").delete().in("entity_id", createdUserIds);
      await supabase.from("users").delete().in("id", createdUserIds);
    }
    if (createdSessionIds.length > 0) {
      await supabase.from("user_sessions").delete().in("id", createdSessionIds);
    }
  });

  it("enforces strict cross-branch isolation for Branch Admin", async () => {
    const { ctx: gulbergAdminCtx } = await createTestSessionForEmail(
      "gulberg.admin@davincidental.pk"
    );

    // Can list only Gulberg branch
    const visibleBranches = await listBranches(gulbergAdminCtx);
    expect(visibleBranches.map((b) => b.id)).toEqual([gulbergBranchId]);

    // Cannot inspect DHA branch detail
    await expect(
      getBranchById(gulbergAdminCtx, dhaBranchId)
    ).rejects.toThrow(ForbiddenError);

    // Cannot list DHA-only staff (e.g. reception.dha@davincidental.pk)
    const visibleUsers = await listUsers(gulbergAdminCtx);
    expect(
      visibleUsers.some((u) => u.email === "reception.dha@davincidental.pk")
    ).toBe(false);

    // Cannot escalate privileges to SUPER_ADMIN
    await expect(
      createUser(
        gulbergAdminCtx,
        {
          firstName: "Escalation",
          lastName: "Attempt",
          email: `escalation-${Date.now()}@davincidental.pk`,
          password: "ValidPassword1",
          status: "ACTIVE",
          allBranchesAccess: false,
          roleId: superAdminRoleId,
          branchIds: [gulbergBranchId],
          primaryBranchId: gulbergBranchId,
        },
        { ipAddress: "127.0.0.1", userAgent: "vitest" }
      )
    ).rejects.toThrow(ForbiddenError);

    // Cannot create staff assigned to unauthorized DHA branch
    await expect(
      createUser(
        gulbergAdminCtx,
        {
          firstName: "CrossBranch",
          lastName: "Attempt",
          email: `crossbranch-${Date.now()}@davincidental.pk`,
          password: "ValidPassword1",
          status: "ACTIVE",
          allBranchesAccess: false,
          roleId: dentistRoleId,
          branchIds: [dhaBranchId],
          primaryBranchId: dhaBranchId,
        },
        { ipAddress: "127.0.0.1", userAgent: "vitest" }
      )
    ).rejects.toThrow(ForbiddenError);
  });

  it("creates staff with audit log and immediately revokes active sessions upon deactivation", async () => {
    const { ctx: superAdminCtx } = await createTestSessionForEmail(
      "admin@davincidental.pk"
    );

    const uniqueEmail = `test.dentist.${Date.now()}@davincidental.pk`;
    const created = await createUser(
      superAdminCtx,
      {
        firstName: "Test",
        lastName: "Clinician",
        email: uniqueEmail,
        jobTitle: "Visiting Prosthodontist",
        password: "ClinicPassword1",
        status: "ACTIVE",
        allBranchesAccess: false,
        roleId: dentistRoleId,
        branchIds: [gulbergBranchId],
        primaryBranchId: gulbergBranchId,
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest" }
    );
    createdUserIds.push(created.id);

    expect(created.employeeCode).toMatch(/^EMP-\d{4}$/);

    // Verify USER_CREATED audit log exists
    const supabase = createSupabaseAdminClient();
    const { data: createAudit } = await supabase
      .from("audit_logs")
      .select("id")
      .eq("entity_id", created.id)
      .eq("action", "USER_CREATED")
      .maybeSingle();
    expect(createAudit).not.toBeNull();

    // Simulate active login session for the newly created user
    const { session: newUserSession } = await createTestSessionForEmail(uniqueEmail);
    const activeCtxBefore = await loadAuthContextBySessionToken(
      newUserSession.tokenId
    );
    expect(activeCtxBefore).not.toBeNull();

    // Deactivate user via Super Admin
    await updateUser(
      superAdminCtx,
      created.id,
      { status: "INACTIVE" },
      { ipAddress: "127.0.0.1", userAgent: "vitest" }
    );

    // Active session must immediately be invalid
    const activeCtxAfter = await loadAuthContextBySessionToken(
      newUserSession.tokenId
    );
    expect(activeCtxAfter).toBeNull();

    // Verify USER_STATUS_CHANGED audit log exists
    const { data: statusAudit } = await supabase
      .from("audit_logs")
      .select("id")
      .eq("entity_id", created.id)
      .eq("action", "USER_STATUS_CHANGED")
      .maybeSingle();
    expect(statusAudit).not.toBeNull();
  });
});

import crypto from "node:crypto";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { verifyPassword } from "@/lib/password";
import { recordAuditLog } from "@/lib/audit";
import { checkRateLimit } from "@/lib/rate-limit";
import { authConfig } from "@/lib/auth.config";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const LOGIN_LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_FAILED_LOGIN_ATTEMPTS = 5;

const credentialsSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "DaVinci Staff Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const parsed = credentialsSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }

        const normalizedEmail = parsed.data.email.toLowerCase();

        // Development-only hardcoded UI preview login when Supabase is not yet configured
        if (
          process.env.NODE_ENV === "development" &&
          (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) &&
          normalizedEmail === "admin@davincidental.pk" &&
          parsed.data.password === "DaVinci@2026!"
        ) {
          return {
            id: "dev-admin-user",
            email: "admin@davincidental.pk",
            name: "Dr. Ayesha DaVinci",
            organizationId: "dev-org-davinci",
            sessionTokenId: "dev-preview-session",
          };
        }
        const ipAddress =
          request?.headers?.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          request?.headers?.get("x-real-ip") ||
          null;
        const userAgent =
          request?.headers?.get("user-agent")?.slice(0, 500) || null;

        const ipLimit = checkRateLimit(
          `login-ip:${ipAddress ?? "unknown"}`,
          20,
          LOGIN_LOCKOUT_WINDOW_MS
        );
        if (!ipLimit.allowed) {
          return null;
        }

        const supabase = createSupabaseAdminClient();
        const windowStart = new Date(
          Date.now() - LOGIN_LOCKOUT_WINDOW_MS
        ).toISOString();

        const { count: recentFailures } = await supabase
          .from("login_history")
          .select("id", { count: "exact", head: true })
          .eq("email", normalizedEmail)
          .eq("success", false)
          .gte("created_at", windowStart);

        if ((recentFailures ?? 0) >= MAX_FAILED_LOGIN_ATTEMPTS) {
          await supabase.from("login_history").insert({
            id: crypto.randomUUID(),
            email: normalizedEmail,
            success: false,
            failure_reason: "RATE_LIMITED",
            ip_address: ipAddress,
            user_agent: userAgent,
          });
          return null;
        }

        const { data: user } = await supabase
          .from("users")
          .select(
            `
            id,
            organization_id,
            employee_code,
            email,
            password_hash,
            first_name,
            last_name,
            status,
            all_branches_access,
            default_branch_id,
            user_branches (
              branch_id,
              is_primary,
              is_active,
              branch:branches ( is_active )
            )
          `
          )
          .eq("email", normalizedEmail)
          .maybeSingle();

        if (!user) {
          await supabase.from("login_history").insert({
            id: crypto.randomUUID(),
            email: normalizedEmail,
            success: false,
            failure_reason: "INVALID_CREDENTIALS",
            ip_address: ipAddress,
            user_agent: userAgent,
          });
          return null;
        }

        if (user.status !== "ACTIVE") {
          await Promise.all([
            supabase.from("login_history").insert({
              id: crypto.randomUUID(),
              organization_id: user.organization_id,
              user_id: user.id,
              email: normalizedEmail,
              success: false,
              failure_reason: `ACCOUNT_${user.status}`,
              ip_address: ipAddress,
              user_agent: userAgent,
            }),
            recordAuditLog({
              organizationId: user.organization_id,
              branchId: user.default_branch_id,
              actorUserId: user.id,
              action: "AUTH_LOGIN_BLOCKED",
              entityType: "Auth",
              entityId: user.id,
              summary: `Blocked login attempt for ${user.status.toLowerCase()} account ${user.email}`,
              metadata: { status: user.status },
              ipAddress,
              userAgent,
            }),
          ]);
          return null;
        }

        const isValid = await verifyPassword(
          parsed.data.password,
          user.password_hash
        );
        if (!isValid) {
          await Promise.all([
            supabase.from("login_history").insert({
              id: crypto.randomUUID(),
              organization_id: user.organization_id,
              user_id: user.id,
              email: normalizedEmail,
              success: false,
              failure_reason: "INVALID_PASSWORD",
              ip_address: ipAddress,
              user_agent: userAgent,
            }),
            recordAuditLog({
              organizationId: user.organization_id,
              branchId: user.default_branch_id,
              actorUserId: user.id,
              action: "AUTH_LOGIN_FAILED",
              entityType: "Auth",
              entityId: user.id,
              summary: `Failed login attempt for ${user.email} (invalid password)`,
              ipAddress,
              userAgent,
            }),
          ]);
          return null;
        }

        const tokenId = crypto.randomUUID();
        const nowIso = new Date().toISOString();
        const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

        const activeBranches = (user.user_branches ?? []).filter(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (ub: any) => ub.is_active && ub.branch?.is_active
        );

        const initialActiveBranchId = user.all_branches_access
          ? null
          : user.default_branch_id &&
              activeBranches.some(
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (b: any) => b.branch_id === user.default_branch_id
              )
            ? user.default_branch_id
            : (activeBranches[0]?.branch_id ?? null);

        await Promise.all([
          supabase.from("user_sessions").insert({
            id: crypto.randomUUID(),
            user_id: user.id,
            token_id: tokenId,
            active_branch_id: initialActiveBranchId,
            ip_address: ipAddress,
            user_agent: userAgent,
            expires_at: expiresAt,
          }),
          supabase
            .from("users")
            .update({ last_login_at: nowIso })
            .eq("id", user.id),
          supabase.from("login_history").insert({
            id: crypto.randomUUID(),
            organization_id: user.organization_id,
            user_id: user.id,
            email: normalizedEmail,
            success: true,
            ip_address: ipAddress,
            user_agent: userAgent,
          }),
          recordAuditLog({
            organizationId: user.organization_id,
            branchId: initialActiveBranchId,
            actorUserId: user.id,
            action: "AUTH_LOGIN_SUCCESS",
            entityType: "Auth",
            entityId: user.id,
            summary: `${user.first_name} ${user.last_name} (${user.employee_code}) signed in`,
            ipAddress,
            userAgent,
          }),
        ]);

        return {
          id: user.id,
          email: user.email,
          name: `${user.first_name} ${user.last_name}`,
          organizationId: user.organization_id,
          sessionTokenId: tokenId,
        };
      },
    }),
  ],
  events: {
    async signOut(message) {
      const token = "token" in message ? message.token : null;
      const sessionTokenId =
        typeof token?.sessionTokenId === "string" ? token.sessionTokenId : null;
      if (!sessionTokenId) return;

      const supabase = createSupabaseAdminClient();
      const { data: existing } = await supabase
        .from("user_sessions")
        .select(
          "id, active_branch_id, revoked_at, user:users ( id, organization_id, email )"
        )
        .eq("token_id", sessionTokenId)
        .maybeSingle();

      if (!existing || existing.revoked_at) return;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const user = existing.user as any;

      await Promise.all([
        supabase
          .from("user_sessions")
          .update({ revoked_at: new Date().toISOString() })
          .eq("id", existing.id),
        user
          ? recordAuditLog({
              organizationId: user.organization_id,
              branchId: existing.active_branch_id,
              actorUserId: user.id,
              action: "AUTH_LOGOUT",
              entityType: "Auth",
              entityId: user.id,
              summary: `${user.email} signed out`,
            })
          : Promise.resolve(),
      ]);
    },
  },
});

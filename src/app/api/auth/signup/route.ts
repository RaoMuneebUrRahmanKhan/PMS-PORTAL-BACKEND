import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { hashPassword } from "@/lib/password";
import { extractRequestMeta, nextSequenceCode, recordAuditLog } from "@/lib/audit";
import { ConflictError, handleApiError, NotFoundError, ValidationError } from "@/lib/errors";
import { checkRateLimit } from "@/lib/rate-limit";

const ALLOWED_SIGNUP_ROLES = [
  "DENTIST",
  "RECEPTIONIST",
  "DENTAL_ASSISTANT",
  "ACCOUNTANT",
  "PHARMACIST",
  "LAB_TECHNICIAN",
] as const;

const signupSchema = z.object({
  firstName: z.string().trim().min(2, "First name is required").max(80),
  lastName: z.string().trim().min(2, "Last name is required").max(80),
  email: z.string().trim().email("Enter a valid work email address"),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
  branchId: z.string().trim().min(1, "Please select your clinic branch"),
  roleCode: z.enum(ALLOWED_SIGNUP_ROLES, {
    errorMap: () => ({ message: "Please select a valid clinical or staff role" }),
  }),
});

export async function POST(request: Request) {
  try {
    const meta = extractRequestMeta(request.headers);
    const ipLimit = checkRateLimit(
      `signup-ip:${meta.ipAddress ?? "unknown"}`,
      10,
      15 * 60 * 1000
    );
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Too many sign-up attempts. Please try again later.",
          },
        },
        {
          status: 429,
          headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json();
    const input = signupSchema.parse(body);
    const normalizedEmail = input.email.toLowerCase();

    const supabase = createSupabaseAdminClient();

    const { data: existingUser } = await supabase
      .from("users")
      .select("id")
      .eq("email", normalizedEmail)
      .maybeSingle();

    if (existingUser) {
      throw new ConflictError("An account with this work email already exists.");
    }

    const { data: branch } = await supabase
      .from("branches")
      .select("id, organization_id, name, code, is_active")
      .eq("id", input.branchId)
      .eq("is_active", true)
      .maybeSingle();

    if (!branch) {
      throw new NotFoundError("Selected clinic branch was not found or is inactive.");
    }

    const { data: role } = await supabase
      .from("roles")
      .select("id, code, name")
      .eq("organization_id", branch.organization_id)
      .eq("code", input.roleCode)
      .eq("is_active", true)
      .maybeSingle();

    if (!role) {
      throw new ValidationError("Requested staff role is not available.");
    }

    const employeeCode = await nextSequenceCode(
      branch.organization_id,
      "EMPLOYEE",
      "EMP",
      4
    );
    const passwordHash = await hashPassword(input.password);
    const userId = crypto.randomUUID();

    const { error: insertUserError } = await supabase.from("users").insert({
      id: userId,
      organization_id: branch.organization_id,
      employee_code: employeeCode,
      email: normalizedEmail,
      password_hash: passwordHash,
      first_name: input.firstName,
      last_name: input.lastName,
      phone: input.phone || null,
      job_title: role.name,
      status: "INACTIVE",
      all_branches_access: false,
      default_branch_id: branch.id,
    });

    if (insertUserError) {
      throw new Error(`Could not create staff account: ${insertUserError.message}`);
    }

    await Promise.all([
      supabase.from("user_branches").insert({
        id: crypto.randomUUID(),
        user_id: userId,
        branch_id: branch.id,
        is_primary: true,
        is_active: true,
      }),
      supabase.from("user_roles").insert({
        id: crypto.randomUUID(),
        user_id: userId,
        role_id: role.id,
        branch_id: branch.id,
      }),
    ]);

    await recordAuditLog({
      organizationId: branch.organization_id,
      branchId: branch.id,
      actorUserId: userId,
      action: "STAFF_SIGNUP_REQUESTED",
      entityType: "User",
      entityId: userId,
      summary: `New ${role.name} registration (${employeeCode}) pending admin approval at ${branch.code}`,
      newValues: {
        email: normalizedEmail,
        roleCode: role.code,
        branchCode: branch.code,
        status: "INACTIVE",
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return NextResponse.json(
      {
        employeeCode,
        message: `Account ${employeeCode} created for ${branch.name}. An administrator will activate your access shortly.`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

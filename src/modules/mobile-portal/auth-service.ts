import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { sendEmail, isSmtpConfigured } from "@/lib/email";
import { hashPassword, verifyPassword } from "@/lib/password";
import { checkRateLimit } from "@/lib/rate-limit";
import { recordAuditLog, type RequestMeta } from "@/lib/audit";
import {
  AppError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/errors";
import {
  generateRefreshToken,
  hashToken,
  REFRESH_TOKEN_TTL_MS,
  signPatientAccessToken,
} from "@/lib/mobile-auth";
import { normalizePhoneNumber } from "@/modules/patients/duplicate-detection";
import type {
  patientLoginSchema,
  patientRegisterSchema,
  requestOtpSchema,
  resetPasswordSchema,
  verifyOtpSchema,
} from "./schemas";
import type { z } from "zod";

const OTP_TTL_MS = 10 * 60 * 1000;

async function resolveDefaultOrganizationId(): Promise<string> {
  const supabase = createSupabaseAdminClient();
  const { data: org } = await supabase
    .from("organizations")
    .select("id")
    .eq("is_active", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!org) {
    throw new NotFoundError("No active clinic organization found.");
  }
  return org.id;
}

function normalizeOtpTarget(target: string, channel?: string): string {
  const trimmed = target.trim();
  if (trimmed.includes("@") || channel === "EMAIL") {
    return trimmed.toLowerCase();
  }
  return normalizePhoneNumber(trimmed);
}

async function createSessionTokens(params: {
  patientAccountId: string;
  patientId: string;
  organizationId: string;
  deviceName?: string;
  platform?: "ios" | "android";
  meta?: RequestMeta;
}) {
  const supabase = createSupabaseAdminClient();
  const sessionId = crypto.randomUUID();
  const refreshToken = generateRefreshToken();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString();

  const { error } = await supabase.from("patient_sessions").insert({
    id: sessionId,
    patient_account_id: params.patientAccountId,
    refresh_token_hash: hashToken(refreshToken),
    device_name: params.deviceName ?? null,
    platform: params.platform ?? null,
    ip_address: params.meta?.ipAddress ?? null,
    user_agent: params.meta?.userAgent ?? null,
    expires_at: expiresAt,
  });

  if (error) {
    throw new Error(`Failed to create patient session: ${error.message}`);
  }

  const access = signPatientAccessToken({
    patientAccountId: params.patientAccountId,
    patientId: params.patientId,
    organizationId: params.organizationId,
    sessionId,
  });

  return {
    accessToken: access.token,
    expiresIn: access.expiresIn,
    refreshToken,
    sessionId,
  };
}

export async function requestPatientOtp(
  input: z.infer<typeof requestOtpSchema>
) {
  const organizationId = await resolveDefaultOrganizationId();
  const target = normalizeOtpTarget(input.target, input.channel);

  const rl = checkRateLimit(`patient-otp:${target}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    throw new AppError(
      "Too many verification requests. Please wait 15 minutes.",
      429,
      "RATE_LIMITED"
    );
  }

  const code = String(crypto.randomInt(100000, 999999));
  const otpId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("patient_otp_verifications").insert({
    id: otpId,
    organization_id: organizationId,
    target,
    channel: input.channel,
    purpose: input.purpose,
    code_hash: hashToken(code),
    expires_at: expiresAt,
  });

  if (error) {
    throw new Error(`Failed to store OTP: ${error.message}`);
  }

  let deliveryStatus: "sent" | "provider_not_configured" | "failed" =
    "provider_not_configured";

  if (input.channel === "EMAIL" && isSmtpConfigured()) {
    const emailResult = await sendEmail({
      to: target,
      subject: "DaVinci Dental — Your Verification Code",
      text: `Your DaVinci Dental verification code is ${code}. It expires in 10 minutes. Do not share this code with anyone.`,
      html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#FAF8F4;border:1px solid #E1DDD6;border-radius:12px;">
        <h2 style="color:#141413;letter-spacing:0.08em;text-transform:uppercase;margin:0 0 8px;">DaVinci Dental</h2>
        <p style="color:#57534A;font-size:14px;">Your one-time verification code is:</p>
        <div style="font-size:28px;font-weight:700;letter-spacing:0.25em;color:#141413;background:#FFFFFF;border:1px solid #C9A96E;border-radius:8px;padding:14px;text-align:center;margin:16px 0;">${code}</div>
        <p style="color:#7A7469;font-size:12px;">This code expires in 10 minutes. If you did not request this, you can safely ignore this email.</p>
      </div>`,
    });
    deliveryStatus = emailResult.sent ? "sent" : "failed";
  }

  return {
    sent: deliveryStatus === "sent" || process.env.NODE_ENV !== "production",
    deliveryStatus,
    channel: input.channel,
    expiresInSeconds: OTP_TTL_MS / 1000,
    ...(process.env.NODE_ENV !== "production" ? { devOtpPreview: code } : {}),
  };
}

export async function verifyPatientOtp(
  input: z.infer<typeof verifyOtpSchema>
) {
  const organizationId = await resolveDefaultOrganizationId();
  const target = normalizeOtpTarget(input.target);
  const supabase = createSupabaseAdminClient();

  const { data: otp } = await supabase
    .from("patient_otp_verifications")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("target", target)
    .eq("purpose", input.purpose)
    .is("verified_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!otp || new Date(otp.expires_at).getTime() <= Date.now()) {
    throw new ValidationError("Verification code is invalid or has expired.");
  }

  if (otp.attempts >= otp.max_attempts) {
    throw new AppError(
      "Maximum verification attempts exceeded. Please request a new code.",
      429,
      "OTP_LOCKED"
    );
  }

  if (otp.code_hash !== hashToken(input.code)) {
    await supabase
      .from("patient_otp_verifications")
      .update({ attempts: otp.attempts + 1 })
      .eq("id", otp.id);
    throw new ValidationError("Incorrect verification code.");
  }

  await supabase
    .from("patient_otp_verifications")
    .update({ verified_at: new Date().toISOString() })
    .eq("id", otp.id);

  return { verified: true, target };
}

export async function registerPatientAccount(
  input: z.infer<typeof patientRegisterSchema>,
  meta?: RequestMeta
) {
  const organizationId = await resolveDefaultOrganizationId();
  const supabase = createSupabaseAdminClient();
  const normalizedPhone = normalizePhoneNumber(input.phone);
  const normalizedEmail = input.email ? input.email.trim().toLowerCase() : null;

  // 1. Ensure branch exists & is active
  const { data: branch } = await supabase
    .from("branches")
    .select("id, name")
    .eq("id", input.branchId)
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .maybeSingle();

  if (!branch) {
    throw new ValidationError("Selected clinic branch is not available.");
  }

  // 2. Check existing patient_accounts
  const { data: existingPhoneAcct } = await supabase
    .from("patient_accounts")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("normalized_phone", normalizedPhone)
    .maybeSingle();

  if (existingPhoneAcct) {
    throw new ConflictError(
      "An account with this phone number already exists. Please sign in."
    );
  }

  if (normalizedEmail) {
    const { data: existingEmailAcct } = await supabase
      .from("patient_accounts")
      .select("id")
      .eq("organization_id", organizationId)
      .ilike("email", normalizedEmail)
      .maybeSingle();

    if (existingEmailAcct) {
      throw new ConflictError(
        "An account with this email already exists. Please sign in."
      );
    }
  }

  // 3. Check if patient already exists in central public.patients
  let targetPatientId: string | null = null;
  let linkedExisting = false;

  if (input.existingPatientCode) {
    const { data: byCode } = await supabase
      .from("patients")
      .select("id, patient_code, date_of_birth, normalized_phone, email")
      .eq("organization_id", organizationId)
      .eq("patient_code", input.existingPatientCode.toUpperCase())
      .maybeSingle();

    if (!byCode) {
      throw new NotFoundError("No clinic patient record matched that Patient ID.");
    }

    const dobMatch =
      new Date(byCode.date_of_birth).toISOString().slice(0, 10) ===
      new Date(input.dateOfBirth).toISOString().slice(0, 10);

    if (!dobMatch || !input.otpCode) {
      throw new AppError(
        "To link an existing clinic record, verify your date of birth and 6-digit OTP.",
        409,
        "EXISTING_PATIENT_LINK_REQUIRED"
      );
    }

    await verifyPatientOtp({
      target: normalizedPhone,
      purpose: "LINK_ACCOUNT",
      code: input.otpCode,
    });
    targetPatientId = byCode.id;
    linkedExisting = true;
  } else {
    const { data: existingByPhone } = await supabase
      .from("patients")
      .select("id, patient_code, date_of_birth")
      .eq("organization_id", organizationId)
      .eq("normalized_phone", normalizedPhone)
      .maybeSingle();

    if (existingByPhone) {
      if (!input.otpCode) {
        throw new AppError(
          "A clinic patient record already exists for this phone number. Please verify your OTP to securely link your account.",
          409,
          "EXISTING_PATIENT_LINK_REQUIRED",
          { patientCode: existingByPhone.patient_code }
        );
      }

      const dobMatch =
        new Date(existingByPhone.date_of_birth).toISOString().slice(0, 10) ===
        new Date(input.dateOfBirth).toISOString().slice(0, 10);
      if (!dobMatch) {
        throw new ValidationError(
          "Date of birth does not match our existing clinic record. Please contact reception."
        );
      }

      await verifyPatientOtp({
        target: normalizedPhone,
        purpose: "LINK_ACCOUNT",
        code: input.otpCode,
      });
      targetPatientId = existingByPhone.id;
      linkedExisting = true;
    }
  }

  // 4. Create new patient in central DB only if not linking an existing one
  if (!targetPatientId) {
    const { data: patientCode, error: seqErr } = await supabase.rpc(
      "next_sequence_code",
      {
        p_organization_id: organizationId,
        p_key: "PATIENT",
        p_fallback_prefix: "PAT",
        p_padding: 6,
      }
    );

    if (seqErr || !patientCode) {
      throw new Error(`Failed to generate patient code: ${seqErr?.message}`);
    }

    targetPatientId = crypto.randomUUID();
    const { error: patErr } = await supabase.from("patients").insert({
      id: targetPatientId,
      organization_id: organizationId,
      patient_code: patientCode,
      registered_branch_id: input.branchId,
      first_name: input.firstName,
      last_name: input.lastName,
      date_of_birth: new Date(input.dateOfBirth).toISOString(),
      gender: input.gender,
      phone: input.phone,
      normalized_phone: normalizedPhone,
      email: normalizedEmail,
      status: "ACTIVE",
    });

    if (patErr) {
      throw new Error(`Failed to create patient record: ${patErr.message}`);
    }

    await supabase.from("patient_branch_access").insert({
      id: crypto.randomUUID(),
      patient_id: targetPatientId,
      branch_id: input.branchId,
      is_home_branch: true,
    });
  }

  // 5. Create 1:1 patient_account
  const accountId = crypto.randomUUID();
  const passwordHash = await hashPassword(input.password);
  const { error: acctErr } = await supabase.from("patient_accounts").insert({
    id: accountId,
    organization_id: organizationId,
    patient_id: targetPatientId,
    email: normalizedEmail,
    phone: input.phone,
    normalized_phone: normalizedPhone,
    password_hash: passwordHash,
    is_phone_verified: Boolean(input.otpCode),
    status: "ACTIVE",
    last_login_at: new Date().toISOString(),
  });

  if (acctErr) {
    throw new Error(`Failed to create patient account: ${acctErr.message}`);
  }

  const tokens = await createSessionTokens({
    patientAccountId: accountId,
    patientId: targetPatientId,
    organizationId,
    deviceName: input.deviceName,
    platform: input.platform,
    meta,
  });

  await Promise.all([
    supabase.from("patient_notifications").insert({
      id: crypto.randomUUID(),
      organization_id: organizationId,
      patient_id: targetPatientId,
      type: "WELCOME",
      title: "Welcome to DaVinci Dental",
      body: linkedExisting
        ? "Your existing clinic record has been securely linked to your mobile app."
        : "Your DaVinci Dental patient account is ready.",
    }),
    recordAuditLog({
      organizationId,
      branchId: input.branchId,
      action: linkedExisting ? "PATIENT_ACCOUNT_LINKED" : "PATIENT_MOBILE_REGISTERED",
      entityType: "PatientAccount",
      entityId: accountId,
      summary: `${input.firstName} ${input.lastName} ${linkedExisting ? "linked existing" : "registered"} mobile patient account`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    }),
  ]);

  return {
    ...tokens,
    linkedExisting,
    patientId: targetPatientId,
  };
}

export async function loginPatientAccount(
  input: z.infer<typeof patientLoginSchema>,
  meta?: RequestMeta
) {
  const organizationId = await resolveDefaultOrganizationId();
  const identifier = input.identifier.trim();
  const isEmail = identifier.includes("@");
  const normalized = isEmail
    ? identifier.toLowerCase()
    : normalizePhoneNumber(identifier);

  const rl = checkRateLimit(`patient-login:${normalized}`, 8, 15 * 60 * 1000);
  if (!rl.allowed) {
    throw new AppError(
      "Too many failed sign-in attempts. Please try again in 15 minutes.",
      429,
      "RATE_LIMITED"
    );
  }

  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("patient_accounts")
    .select(
      `
      id,
      organization_id,
      patient_id,
      email,
      phone,
      password_hash,
      status,
      patient:patients ( id, patient_code, first_name, last_name, registered_branch_id )
    `
    )
    .eq("organization_id", organizationId);

  query = isEmail
    ? query.ilike("email", normalized)
    : query.eq("normalized_phone", normalized);

  const { data: account } = await query.maybeSingle();

  if (!account) {
    throw new UnauthorizedError("Invalid credentials.");
  }

  if (account.status !== "ACTIVE") {
    throw new UnauthorizedError("Your patient account is inactive.");
  }

  const valid = await verifyPassword(input.password, account.password_hash);
  if (!valid) {
    throw new UnauthorizedError("Invalid credentials.");
  }

  await supabase
    .from("patient_accounts")
    .update({ last_login_at: new Date().toISOString() })
    .eq("id", account.id);

  const tokens = await createSessionTokens({
    patientAccountId: account.id,
    patientId: account.patient_id,
    organizationId: account.organization_id,
    deviceName: input.deviceName,
    platform: input.platform,
    meta,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pat = account.patient as any;
  return {
    ...tokens,
    patient: pat,
  };
}

export async function refreshPatientSession(
  rawRefreshToken: string,
  meta?: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const tokenHash = hashToken(rawRefreshToken);

  const { data: existing } = await supabase
    .from("patient_sessions")
    .select(
      `
      id,
      patient_account_id,
      device_name,
      platform,
      expires_at,
      revoked_at,
      account:patient_accounts ( id, patient_id, organization_id, status )
    `
    )
    .eq("refresh_token_hash", tokenHash)
    .maybeSingle();

  if (
    !existing ||
    existing.revoked_at ||
    new Date(existing.expires_at).getTime() <= Date.now()
  ) {
    throw new UnauthorizedError("Refresh token is invalid or expired.");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const account = existing.account as any;
  if (!account || account.status !== "ACTIVE") {
    throw new UnauthorizedError("Patient account is inactive.");
  }

  await supabase
    .from("patient_sessions")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", existing.id);

  return createSessionTokens({
    patientAccountId: account.id,
    patientId: account.patient_id,
    organizationId: account.organization_id,
    deviceName: existing.device_name ?? undefined,
    platform: existing.platform ?? undefined,
    meta,
  });
}

export async function logoutPatientSession(sessionId: string) {
  const supabase = createSupabaseAdminClient();
  await supabase
    .from("patient_sessions")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", sessionId);
  return { loggedOut: true };
}

export async function resetPatientPassword(
  input: z.infer<typeof resetPasswordSchema>
) {
  const organizationId = await resolveDefaultOrganizationId();
  const target = normalizeOtpTarget(input.target);

  await verifyPatientOtp({
    target,
    purpose: "RESET_PASSWORD",
    code: input.code,
  });

  const supabase = createSupabaseAdminClient();
  const isEmail = target.includes("@");
  let query = supabase
    .from("patient_accounts")
    .select("id")
    .eq("organization_id", organizationId);

  query = isEmail
    ? query.ilike("email", target)
    : query.eq("normalized_phone", target);

  const { data: account } = await query.maybeSingle();
  if (!account) {
    throw new NotFoundError("No patient account found for this contact.");
  }

  const passwordHash = await hashPassword(input.newPassword);
  const nowIso = new Date().toISOString();

  await Promise.all([
    supabase
      .from("patient_accounts")
      .update({
        password_hash: passwordHash,
        password_changed_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", account.id),
    supabase
      .from("patient_sessions")
      .update({ revoked_at: nowIso })
      .eq("patient_account_id", account.id)
      .is("revoked_at", null),
  ]);

  return { reset: true };
}

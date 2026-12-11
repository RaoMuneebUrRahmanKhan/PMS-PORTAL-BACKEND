import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/errors";
import { checkRateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/email";

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid work email address"),
});

export async function POST(request: Request) {
  try {
    const meta = extractRequestMeta(request.headers);
    const ipKey = `forgot-ip:${meta.ipAddress ?? "unknown"}`;
    const ipLimit = checkRateLimit(ipKey, 10, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "Too many password reset requests. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json();
    const { email } = forgotPasswordSchema.parse(body);
    const normalizedEmail = email.toLowerCase();

    const emailLimit = checkRateLimit(
      `forgot-email:${normalizedEmail}`,
      3,
      15 * 60 * 1000
    );
    if (!emailLimit.allowed) {
      return NextResponse.json({
        message:
          "If an active DaVinci staff account matches that email, your branch administrator and password reset queue have been notified.",
      });
    }

    const supabase = createSupabaseAdminClient();
    const { data: user } = await supabase
      .from("users")
      .select("id, organization_id, default_branch_id, email, first_name, employee_code")
      .eq("email", normalizedEmail)
      .maybeSingle();

    if (user) {
      await sendEmail({
        to: user.email,
        subject: "DaVinci Dental PMS — Password Reset Request",
        text: `Dear ${user.first_name},\n\nA password reset was requested for your DaVinci Dental PMS staff account (${user.employee_code}).\n\nPlease contact your Branch Administrator or Super Admin to issue a temporary password reset under Staff & Users.\n\nIf you did not request this, please ignore this email or notify clinic administration immediately.\n\n— DaVinci Dental Clinics`,
      }).catch(() => {});

      await recordAuditLog({
        organizationId: user.organization_id,
        branchId: user.default_branch_id,
        actorUserId: user.id,
        action: "PASSWORD_RESET_REQUESTED",
        entityType: "Auth",
        entityId: user.id,
        summary: `Password reset requested for ${user.email}`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }

    return NextResponse.json({
      message:
        "If an active DaVinci staff account matches that email, your branch administrator and password reset queue have been notified.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}

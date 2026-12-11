import crypto from "node:crypto";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  assertBranchAccess,
  resolveScopedBranchIds,
  type AuthContext,
} from "@/lib/permissions-core";
import { recordAuditLog, type RequestMeta } from "@/lib/audit";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { isSmtpConfigured, sendEmail } from "@/lib/email";
import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  renderNotificationTemplate,
  type NotificationChannel,
} from "./templates";
import { sendNotificationSchema, upsertTemplateSchema } from "./schemas";

export type SendNotificationInput = z.infer<typeof sendNotificationSchema>;
export type UpsertTemplateInput = z.infer<typeof upsertTemplateSchema>;

async function deliverViaAdapter(
  channel: NotificationChannel,
  recipient: string,
  message: string,
  subject?: string | null
): Promise<{ ok: boolean; providerMessageId?: string; error?: string }> {
  if (channel === "EMAIL" && isSmtpConfigured()) {
    const res = await sendEmail({
      to: recipient,
      subject: subject || "DaVinci Dental Clinics — Appointment Notification",
      text: message,
    });
    if (!res.sent) {
      return { ok: false, error: res.error || "SMTP delivery failed" };
    }
    return {
      ok: true,
      providerMessageId: res.messageId || `smtp-${crypto.randomUUID().slice(0, 8)}`,
    };
  }

  const webhookUrl =
    channel === "WHATSAPP"
      ? process.env.WHATSAPP_WEBHOOK_URL
      : channel === "SMS"
        ? process.env.SMS_WEBHOOK_URL
        : process.env.EMAIL_WEBHOOK_URL;

  if (!webhookUrl) {
    // Local / sandboxed dispatch mode when external provider webhook is not configured
    return {
      ok: true,
      providerMessageId: `local-${channel.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`,
    };
  }

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, recipient, message }),
    });
    if (!res.ok) {
      return { ok: false, error: `Provider HTTP ${res.status}` };
    }
    const data = await res.json().catch(() => ({}));
    return {
      ok: true,
      providerMessageId: String(data?.id ?? data?.messageId ?? crypto.randomUUID()),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Delivery request failed",
    };
  }
}

export async function listNotificationLogs(
  ctx: AuthContext,
  filters?: { branchId?: string; patientId?: string }
) {
  const supabase = createSupabaseAdminClient();
  const scopedBranchIds = resolveScopedBranchIds(ctx, filters?.branchId);

  let q = supabase
    .from("notification_logs")
    .select(
      `
      *,
      patient:patients ( id, patient_code, first_name, last_name ),
      branch:branches ( id, code, name ),
      appointment:appointments ( id, appointment_code )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .limit(60);

  if (scopedBranchIds !== null) {
    if (scopedBranchIds.length === 0) return [];
    q = q.in("branch_id", scopedBranchIds);
  }
  if (filters?.patientId) {
    q = q.eq("patient_id", filters.patientId);
  }

  const { data, error } = await q;
  if (error) {
    throw new Error(`Failed to load notification logs: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((row: any) => ({
    id: row.id as string,
    channel: row.channel as NotificationChannel,
    recipient: row.recipient as string,
    message: row.message as string,
    status: row.status as "PENDING" | "SENT" | "DELIVERED" | "FAILED",
    providerMessageId: (row.provider_message_id as string | null) ?? null,
    errorMessage: (row.error_message as string | null) ?? null,
    sentAt: row.sent_at ? new Date(row.sent_at) : null,
    createdAt: new Date(row.created_at),
    patient: row.patient
      ? {
          id: row.patient.id,
          patientCode: row.patient.patient_code,
          firstName: row.patient.first_name,
          lastName: row.patient.last_name,
        }
      : null,
    branch: row.branch
      ? { id: row.branch.id, code: row.branch.code, name: row.branch.name }
      : null,
    appointment: row.appointment
      ? { id: row.appointment.id, appointmentCode: row.appointment.appointment_code }
      : null,
  }));
}

export async function listNotificationTemplates(ctx: AuthContext) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("notification_templates")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .order("code", { ascending: true });

  if (error) {
    throw new Error(`Failed to load notification templates: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const saved = (data ?? []).map((t: any) => ({
    id: t.id as string,
    code: t.code as keyof typeof DEFAULT_NOTIFICATION_TEMPLATES,
    name: t.name as string,
    channel: t.channel as NotificationChannel,
    subject: (t.subject as string | null) ?? null,
    body: t.body as string,
    isActive: Boolean(t.is_active),
  }));

  if (saved.length > 0) return saved;

  return (
    Object.entries(DEFAULT_NOTIFICATION_TEMPLATES) as [
      keyof typeof DEFAULT_NOTIFICATION_TEMPLATES,
      string,
    ][]
  ).map(([code, body]) => ({
    id: `default-${code}`,
    code,
    name: code.replace(/_/g, " "),
    channel: "WHATSAPP" as NotificationChannel,
    subject: null,
    body,
    isActive: true,
  }));
}

export async function upsertNotificationTemplate(
  ctx: AuthContext,
  input: UpsertTemplateInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const { data: existing } = await supabase
    .from("notification_templates")
    .select("id")
    .eq("organization_id", ctx.organizationId)
    .eq("code", input.code)
    .eq("channel", input.channel)
    .maybeSingle();

  const id = existing?.id ?? crypto.randomUUID();
  const { error } = await supabase.from("notification_templates").upsert(
    {
      id,
      organization_id: ctx.organizationId,
      code: input.code,
      name: input.name,
      channel: input.channel,
      subject: input.subject || null,
      body: input.body,
      is_active: input.isActive,
      updated_at: nowIso,
    },
    { onConflict: "organization_id,code,channel" }
  );

  if (error) {
    throw new Error(`Failed to save notification template: ${error.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: ctx.activeBranchId,
    actorUserId: ctx.userId,
    action: "NOTIFICATION_TEMPLATE_UPDATED",
    entityType: "NotificationTemplate",
    entityId: id,
    summary: `Updated ${input.channel} template for ${input.code}`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id };
}

export async function dispatchNotification(
  ctx: AuthContext,
  input: SendNotificationInput,
  meta: RequestMeta
) {
  assertBranchAccess(ctx, input.branchId);
  const supabase = createSupabaseAdminClient();

  const [{ data: patient }, { data: branch }, { data: customTemplate }] =
    await Promise.all([
      supabase
        .from("patients")
        .select("id, first_name, last_name, phone, email, patient_code")
        .eq("id", input.patientId)
        .eq("organization_id", ctx.organizationId)
        .maybeSingle(),
      supabase
        .from("branches")
        .select("id, name, code, timezone")
        .eq("id", input.branchId)
        .eq("organization_id", ctx.organizationId)
        .maybeSingle(),
      supabase
        .from("notification_templates")
        .select("subject, body, is_active")
        .eq("organization_id", ctx.organizationId)
        .eq("code", input.templateCode)
        .eq("channel", input.channel)
        .maybeSingle(),
    ]);

  if (!patient) throw new NotFoundError("Patient not found.");
  if (!branch) throw new NotFoundError("Branch not found.");

  const recipient =
    input.channel === "EMAIL" ? patient.email : patient.phone;
  if (!recipient) {
    throw new ValidationError(
      `Patient does not have a ${input.channel === "EMAIL" ? "valid email" : "phone number"} on file.`
    );
  }

  let doctorName = "your DaVinci Dentist";
  let appointmentCode = "APPOINTMENT";
  let appointmentDate = new Date().toLocaleDateString("en-PK");
  let appointmentTime = "scheduled time";

  if (input.appointmentId) {
    const { data: apt } = await supabase
      .from("appointments")
      .select("appointment_code, scheduled_start, doctor:doctors(first_name, last_name)")
      .eq("id", input.appointmentId)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle();

    if (apt) {
      appointmentCode = apt.appointment_code;
      const dt = new Date(apt.scheduled_start);
      const tz = branch.timezone || "Asia/Karachi";
      appointmentDate = dt.toLocaleDateString("en-PK", { timeZone: tz });
      appointmentTime = dt.toLocaleTimeString("en-PK", {
        timeZone: tz,
        hour: "2-digit",
        minute: "2-digit",
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const doc = apt.doctor as any;
      if (doc) {
        doctorName = `Dr. ${doc.first_name} ${doc.last_name}`;
      }
    }
  }

  const templateBody =
    customTemplate && customTemplate.is_active
      ? customTemplate.body
      : DEFAULT_NOTIFICATION_TEMPLATES[input.templateCode];

  const message =
    input.customMessage?.trim() ||
    renderNotificationTemplate(templateBody, {
      patientName: `${patient.first_name} ${patient.last_name}`,
      doctorName,
      branchName: branch.name,
      appointmentCode,
      appointmentDate,
      appointmentTime,
    });

  const delivery = await deliverViaAdapter(
    input.channel,
    recipient,
    message,
    customTemplate?.subject
  );
  const logId = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  await supabase.from("notification_logs").insert({
    id: logId,
    organization_id: ctx.organizationId,
    branch_id: input.branchId,
    patient_id: input.patientId,
    appointment_id: input.appointmentId || null,
    channel: input.channel,
    recipient,
    message,
    status: delivery.ok ? "SENT" : "FAILED",
    provider_message_id: delivery.providerMessageId ?? null,
    error_message: delivery.error ?? null,
    sent_at: delivery.ok ? nowIso : null,
  });

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: delivery.ok ? "NOTIFICATION_SENT" : "NOTIFICATION_FAILED",
    entityType: "NotificationLog",
    entityId: logId,
    summary: `${delivery.ok ? "Sent" : "Failed"} ${input.channel} ${input.templateCode} to ${patient.patient_code}`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return {
    id: logId,
    status: delivery.ok ? "SENT" : "FAILED",
    recipient,
    message,
    error: delivery.error ?? null,
  };
}

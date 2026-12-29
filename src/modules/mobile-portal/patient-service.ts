import { recordAuditLog, type RequestMeta } from "@/lib/audit";
import { sendPatientNotification } from "@/lib/expo-push";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import type { PatientAuthContext } from "@/lib/mobile-auth";
import type { AuthContext } from "@/lib/permissions-core";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { createPatientDocumentSignedUrl } from "@/lib/supabase/storage";
import { getAvailableSlots } from "@/modules/appointments/service";
import { DEFAULT_TYPE_DURATIONS } from "@/modules/appointments/status-machine";
import { normalizePhoneNumber } from "@/modules/patients/duplicate-detection";
import crypto from "node:crypto";
import type { z } from "zod";
import type {
  mobileBookAppointmentSchema,
  mobileFeedbackSchema,
  mobilePushTokenSchema,
  mobileRescheduleSchema,
  mobileUpdateProfileSchema,
} from "./schemas";

function buildOrgReadAuthContext(ctx: PatientAuthContext): AuthContext {
  return {
    userId: ctx.patientId,
    sessionId: ctx.sessionId,
    sessionTokenId: ctx.sessionId,
    organizationId: ctx.organizationId,
    organizationName: "DaVinci Dental",
    currency: "PKR",
    timezone: "Asia/Karachi",
    employeeCode: "PATIENT",
    email: ctx.email ?? ctx.phone,
    firstName: "Patient",
    lastName: "",
    fullName: "Patient",
    jobTitle: null,
    allBranchesAccess: true,
    isSuperAdmin: false,
    activeBranchId: null,
    authorizedBranches: [],
    roles: [],
    globalPermissions: [],
    branchPermissions: {},
    effectivePermissions: [],
  };
}

export async function getMobileDashboard(ctx: PatientAuthContext) {
  const supabase = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const [
    { data: patient },
    { data: upcomingApts },
    { data: prescriptions },
    { data: treatmentPlans },
    { data: invoices },
    { count: unreadNotifications },
  ] = await Promise.all([
    supabase
      .from("patients")
      .select(
        "id, patient_code, first_name, last_name, phone, email, date_of_birth, gender, blood_group, registered_branch_id, registered_branch:branches ( id, name, code, city )"
      )
      .eq("id", ctx.patientId)
      .single(),
    supabase
      .from("appointments")
      .select(
        `
        id, appointment_code, type, status, scheduled_start, scheduled_end, duration_minutes, reason,
        branch:branches ( id, name, code, city, address ),
        doctor:doctors ( id, doctor_code, first_name, last_name, specialization )
      `
      )
      .eq("patient_id", ctx.patientId)
      .gte("scheduled_start", nowIso)
      .not("status", "in", "(CANCELLED,NO_SHOW,COMPLETED)")
      .order("scheduled_start", { ascending: true })
      .limit(3),
    supabase
      .from("prescriptions")
      .select(
        `
        id, prescription_code, diagnosis, issued_at,
        doctor:doctors ( id, first_name, last_name, specialization ),
        items:prescription_items ( id, medication_name, dosage, frequency, duration )
      `
      )
      .eq("patient_id", ctx.patientId)
      .order("issued_at", { ascending: false })
      .limit(3),
    supabase
      .from("treatment_plans")
      .select(
        `
        id, title, status, estimated_total, updated_at,
        doctor:doctors ( id, first_name, last_name ),
        items:treatment_plan_items ( id, status )
      `
      )
      .eq("patient_id", ctx.patientId)
      .in("status", ["PROPOSED", "APPROVED", "IN_PROGRESS"])
      .order("updated_at", { ascending: false })
      .limit(2),
    supabase
      .from("invoices")
      .select("id, invoice_code, total, paid_amount, balance_due, status, due_date")
      .eq("patient_id", ctx.patientId)
      .in("status", ["ISSUED", "PARTIALLY_PAID", "OVERDUE"]),
    supabase
      .from("patient_notifications")
      .select("id", { count: "exact", head: true })
      .eq("patient_id", ctx.patientId)
      .eq("is_read", false),
  ]);

  const outstandingBalance = (invoices ?? []).reduce(
    (sum, inv) => sum + (inv.balance_due ?? 0),
    0
  );

  return {
    patient,
    nextAppointment: upcomingApts?.[0] ?? null,
    upcomingAppointments: upcomingApts ?? [],
    recentPrescriptions: prescriptions ?? [],
    activeTreatmentPlans: treatmentPlans ?? [],
    outstandingBalance,
    unpaidInvoicesCount: invoices?.length ?? 0,
    unreadNotificationsCount: unreadNotifications ?? 0,
  };
}

export async function listMobileBranches() {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("branches")
    .select(
      "id, code, name, type, phone, email, address, city, state, country, timezone, operating_hours, is_headquarters"
    )
    .eq("is_active", true)
    .order("is_headquarters", { ascending: false })
    .order("name", { ascending: true });

  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listMobileDoctors(branchId?: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("doctors")
    .select(
      `
      id, doctor_code, first_name, last_name, qualifications, specialization,
      experience_years, default_consultation_fee, bio, status,
      doctor_branches (
        branch_id, consultation_fee, slot_duration_minutes, is_primary, is_active,
        branch:branches ( id, code, name, city )
      ),
      doctor_schedules (
        branch_id, day_of_week, is_working, start_time, end_time, slot_duration_minutes
      )
    `
    )
    .eq("status", "ACTIVE")
    .order("first_name", { ascending: true });

  if (error) throw new Error(error.message);

  const doctors = (data ?? []).map((doc) => ({
    ...doc,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doctor_branches: (doc.doctor_branches ?? []).filter((db: any) => db.is_active),
  }));

  if (branchId) {
    return doctors.filter((doc) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      doc.doctor_branches.some((db: any) => db.branch_id === branchId)
    );
  }
  return doctors;
}

export async function getMobileAvailableSlots(
  ctx: PatientAuthContext,
  params: {
    doctorId: string;
    branchId: string;
    date: string;
    durationMinutes?: number;
    excludeAppointmentId?: string;
  }
) {
  return getAvailableSlots(buildOrgReadAuthContext(ctx), params);
}

export async function listMobileAppointments(
  ctx: PatientAuthContext,
  filter?: "upcoming" | "completed" | "cancelled" | "all"
) {
  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("appointments")
    .select(
      `
      id, appointment_code, branch_id, doctor_id, type, status, is_walk_in,
      scheduled_start, scheduled_end, duration_minutes, reason, notes,
      cancellation_reason, cancelled_at, created_at, updated_at,
      branch:branches ( id, code, name, city, address, phone ),
      doctor:doctors ( id, doctor_code, first_name, last_name, specialization, qualifications )
    `
    )
    .eq("patient_id", ctx.patientId)
    .order("scheduled_start", { ascending: filter === "upcoming" });

  const nowIso = new Date().toISOString();
  if (filter === "upcoming") {
    query = query
      .gte("scheduled_start", nowIso)
      .not("status", "in", "(CANCELLED,NO_SHOW,COMPLETED)");
  } else if (filter === "completed") {
    query = query.eq("status", "COMPLETED");
  } else if (filter === "cancelled") {
    query = query.in("status", ["CANCELLED", "NO_SHOW"]);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function bookMobileAppointment(
  ctx: PatientAuthContext,
  input: z.infer<typeof mobileBookAppointmentSchema>,
  idempotencyKey?: string | null,
  meta?: RequestMeta
) {
  const supabase = createSupabaseAdminClient();

  if (idempotencyKey) {
    const { data: cached } = await supabase
      .from("mobile_idempotency_keys")
      .select("response_status, response_body, expires_at")
      .eq("patient_id", ctx.patientId)
      .eq("endpoint", "POST:/api/mobile/v1/appointments")
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (cached && new Date(cached.expires_at).getTime() > Date.now()) {
      return cached.response_body;
    }
  }

  const scheduledStart = new Date(input.scheduledStart);
  if (Number.isNaN(scheduledStart.getTime()) || scheduledStart.getTime() < Date.now()) {
    throw new ValidationError("Appointment must be scheduled in the future.");
  }

  const durationMinutes =
    input.durationMinutes ?? DEFAULT_TYPE_DURATIONS[input.type] ?? 30;
  const scheduledEnd = new Date(
    scheduledStart.getTime() + durationMinutes * 60_000
  );

  // Verify slot is available unless patient explicitly requested a custom time
  // (book_appointment_atomic still enforces zero doctor/patient overlap via advisory lock).
  if (!input.isCustomTime) {
    const dateStr = scheduledStart.toISOString().slice(0, 10);
    const slotCheck = await getAvailableSlots(buildOrgReadAuthContext(ctx), {
      doctorId: input.doctorId,
      branchId: input.branchId,
      date: dateStr,
      durationMinutes,
    });

    const matchingSlot = slotCheck.slots.find(
      (s) => s.startIso === scheduledStart.toISOString() && s.status === "AVAILABLE"
    );
    if (!matchingSlot) {
      throw new ConflictError(
        "The selected time slot is no longer available. Please pick another slot."
      );
    }
  }

  const appointmentId = crypto.randomUUID();
  const { data: appointmentCode, error } = await supabase.rpc(
    "book_appointment_atomic",
    {
      p_id: appointmentId,
      p_organization_id: ctx.organizationId,
      p_branch_id: input.branchId,
      p_patient_id: ctx.patientId,
      p_doctor_id: input.doctorId,
      p_appointment_type_id: null,
      p_type: input.type,
      p_is_walk_in: false,
      p_scheduled_start: scheduledStart.toISOString(),
      p_scheduled_end: scheduledEnd.toISOString(),
      p_duration_minutes: durationMinutes,
      p_reason: input.reason ?? null,
      p_notes: input.notes ?? null,
      p_created_by_id: null,
    }
  );

  if (error) {
    if (error.message.includes("CONFLICT:")) {
      throw new ConflictError(error.message.replace("CONFLICT: ", ""));
    }
    throw new Error(`Failed to book appointment: ${error.message}`);
  }

  const { data: appointment } = await supabase
    .from("appointments")
    .select(
      `
      *,
      branch:branches ( id, code, name, city, address ),
      doctor:doctors ( id, doctor_code, first_name, last_name, specialization )
    `
    )
    .eq("id", appointmentId)
    .single();

  await Promise.all([
    sendPatientNotification({
      organizationId: ctx.organizationId,
      patientId: ctx.patientId,
      type: "APPOINTMENT_BOOKED",
      title: "Appointment Booked",
      body: `Appointment ${appointmentCode} has been scheduled.`,
      data: { appointmentId, appointmentCode },
    }),
    recordAuditLog({
      organizationId: ctx.organizationId,
      branchId: input.branchId,
      action: "MOBILE_APPOINTMENT_BOOKED",
      entityType: "Appointment",
      entityId: appointmentId,
      summary: `Patient booked appointment ${appointmentCode} via mobile app`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    }),
  ]);

  const result = { appointment };
  if (idempotencyKey) {
    await supabase.from("mobile_idempotency_keys").upsert({
      id: crypto.randomUUID(),
      patient_id: ctx.patientId,
      endpoint: "POST:/api/mobile/v1/appointments",
      idempotency_key: idempotencyKey,
      response_status: 201,
      response_body: result,
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });
  }

  return result;
}

export async function rescheduleMobileAppointment(
  ctx: PatientAuthContext,
  appointmentId: string,
  input: z.infer<typeof mobileRescheduleSchema>,
  meta?: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("appointments")
    .select("*")
    .eq("id", appointmentId)
    .eq("patient_id", ctx.patientId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Appointment not found.");
  }

  if (["COMPLETED", "CANCELLED", "NO_SHOW", "IN_CONSULTATION"].includes(existing.status)) {
    throw new ValidationError(
      `Cannot reschedule an appointment with status ${existing.status}.`
    );
  }

  const nextStart = new Date(input.scheduledStart);
  if (Number.isNaN(nextStart.getTime()) || nextStart.getTime() < Date.now()) {
    throw new ValidationError("Rescheduled time must be in the future.");
  }

  const duration = input.durationMinutes ?? existing.duration_minutes;
  const nextEnd = new Date(nextStart.getTime() + duration * 60_000);

  const slotCheck = await getAvailableSlots(buildOrgReadAuthContext(ctx), {
    doctorId: existing.doctor_id,
    branchId: existing.branch_id,
    date: nextStart.toISOString().slice(0, 10),
    durationMinutes: duration,
    excludeAppointmentId: existing.id,
  });

  const matchingSlot = slotCheck.slots.find(
    (s) => s.startIso === nextStart.toISOString() && s.status === "AVAILABLE"
  );
  if (!matchingSlot) {
    throw new ConflictError("Requested reschedule slot is not available.");
  }

  const { error } = await supabase
    .from("appointments")
    .update({
      scheduled_start: nextStart.toISOString(),
      scheduled_end: nextEnd.toISOString(),
      duration_minutes: duration,
      status: "SCHEDULED",
      updated_at: new Date().toISOString(),
    })
    .eq("id", existing.id)
    .eq("patient_id", ctx.patientId);

  if (error) throw new Error(error.message);

  await Promise.all([
    supabase.from("appointment_status_history").insert({
      id: crypto.randomUUID(),
      appointment_id: existing.id,
      from_status: existing.status,
      to_status: "SCHEDULED",
      reason: input.reason ?? "Rescheduled by patient via mobile app",
    }),
    sendPatientNotification({
      organizationId: ctx.organizationId,
      patientId: ctx.patientId,
      type: "APPOINTMENT_RESCHEDULED",
      title: "Appointment Rescheduled",
      body: `Appointment ${existing.appointment_code} has been rescheduled.`,
      data: { appointmentId: existing.id },
    }),
    recordAuditLog({
      organizationId: ctx.organizationId,
      branchId: existing.branch_id,
      action: "MOBILE_APPOINTMENT_RESCHEDULED",
      entityType: "Appointment",
      entityId: existing.id,
      summary: `Patient rescheduled appointment ${existing.appointment_code}`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    }),
  ]);

  const { data: updated } = await supabase
    .from("appointments")
    .select(
      `*, branch:branches ( id, code, name, city ), doctor:doctors ( id, first_name, last_name, specialization )`
    )
    .eq("id", existing.id)
    .single();

  return { appointment: updated };
}

export async function cancelMobileAppointment(
  ctx: PatientAuthContext,
  appointmentId: string,
  reason: string,
  meta?: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("appointments")
    .select("*")
    .eq("id", appointmentId)
    .eq("patient_id", ctx.patientId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Appointment not found.");
  }

  if (["COMPLETED", "CANCELLED", "NO_SHOW"].includes(existing.status)) {
    throw new ValidationError(
      `Appointment is already ${existing.status.toLowerCase()}.`
    );
  }

  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from("appointments")
    .update({
      status: "CANCELLED",
      cancellation_reason: reason,
      cancelled_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", existing.id)
    .eq("patient_id", ctx.patientId);

  if (error) throw new Error(error.message);

  await Promise.all([
    supabase.from("appointment_status_history").insert({
      id: crypto.randomUUID(),
      appointment_id: existing.id,
      from_status: existing.status,
      to_status: "CANCELLED",
      reason,
    }),
    sendPatientNotification({
      organizationId: ctx.organizationId,
      patientId: ctx.patientId,
      type: "APPOINTMENT_CANCELLED",
      title: "Appointment Cancelled",
      body: `Appointment ${existing.appointment_code} has been cancelled.`,
      data: { appointmentId: existing.id },
    }),
    recordAuditLog({
      organizationId: ctx.organizationId,
      branchId: existing.branch_id,
      action: "MOBILE_APPOINTMENT_CANCELLED",
      entityType: "Appointment",
      entityId: existing.id,
      summary: `Patient cancelled appointment ${existing.appointment_code}: ${reason}`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    }),
  ]);

  return { cancelled: true, appointmentId: existing.id };
}

export async function listMobilePrescriptions(ctx: PatientAuthContext) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("prescriptions")
    .select(
      `
      id, prescription_code, diagnosis, notes, issued_at,
      branch:branches ( id, name, code, city, phone, address ),
      doctor:doctors ( id, doctor_code, first_name, last_name, qualifications, specialization ),
      items:prescription_items ( id, medication_name, dosage, frequency, duration, route, instructions )
    `
    )
    .eq("patient_id", ctx.patientId)
    .order("issued_at", { ascending: false });

  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getMobileRecords(ctx: PatientAuthContext) {
  const supabase = createSupabaseAdminClient();

  const [
    { data: patient },
    { data: consultations },
    { data: documents },
    { data: odontogram },
  ] = await Promise.all([
    supabase
      .from("patients")
      .select("medical_history, dental_history, blood_group")
      .eq("id", ctx.patientId)
      .single(),
    supabase
      .from("consultations")
      .select(
        `
        id, chief_complaint, clinical_findings, diagnosis, vitals,
        procedures_performed, follow_up_notes, next_visit_date, created_at,
        branch:branches ( id, name, city ),
        doctor:doctors ( id, first_name, last_name, specialization )
      `
      )
      .eq("patient_id", ctx.patientId)
      .eq("patient_visible", true)
      .order("created_at", { ascending: false }),
    supabase
      .from("patient_documents")
      .select(
        `
        id, title, category, file_name, stored_key, mime_type, file_size_bytes, notes, created_at,
        branch:branches ( id, name )
      `
      )
      .eq("patient_id", ctx.patientId)
      .eq("patient_visible", true)
      .order("created_at", { ascending: false }),
    supabase
      .from("odontogram_entries")
      .select("id, tooth_number, surface, condition, notes, recorded_at")
      .eq("patient_id", ctx.patientId)
      .order("recorded_at", { ascending: false }),
  ]);

  // Generate 120s signed URLs for patient-authorized documents
  const signedDocs = await Promise.all(
    (documents ?? []).map(async (doc) => {
      let signedUrl: string | null = null;
      try {
        signedUrl = await createPatientDocumentSignedUrl(
          doc.stored_key,
          doc.file_name,
          300
        );
      } catch {
        signedUrl = null;
      }
      return {
        id: doc.id,
        title: doc.title,
        category: doc.category,
        fileName: doc.file_name,
        mimeType: doc.mime_type,
        fileSizeBytes: doc.file_size_bytes,
        notes: doc.notes,
        createdAt: doc.created_at,
        branch: doc.branch,
        signedUrl,
      };
    })
  );

  return {
    medicalHistory: patient?.medical_history ?? null,
    dentalHistory: patient?.dental_history ?? null,
    bloodGroup: patient?.blood_group ?? null,
    consultations: consultations ?? [],
    documents: signedDocs,
    odontogram: odontogram ?? [],
  };
}

export async function listMobileTreatments(ctx: PatientAuthContext) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("treatment_plans")
    .select(
      `
      id, title, status, estimated_total, notes, created_at, updated_at,
      branch:branches ( id, name, city ),
      doctor:doctors ( id, first_name, last_name, specialization ),
      items:treatment_plan_items (
        id, procedure_name, tooth_number, surface, estimated_fee, discount, status, completed_at, notes
      )
    `
    )
    .eq("patient_id", ctx.patientId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listMobileBilling(ctx: PatientAuthContext) {
  const supabase = createSupabaseAdminClient();
  const [{ data: invoices, error: invErr }, { data: payments, error: payErr }] =
    await Promise.all([
      supabase
        .from("invoices")
        .select(
          `
          id, invoice_code, subtotal, discount, tax, total, paid_amount, balance_due,
          status, due_date, notes, created_at,
          branch:branches ( id, name, code, city, phone ),
          items:invoice_items ( id, description, tooth_number, quantity, unit_price, discount, line_total )
        `
        )
        .eq("patient_id", ctx.patientId)
        .neq("status", "DRAFT")
        .order("created_at", { ascending: false }),
      supabase
        .from("payments")
        .select(
          "id, invoice_id, amount, method, reference_number, is_refund, notes, paid_at"
        )
        .eq("patient_id", ctx.patientId)
        .order("paid_at", { ascending: false }),
    ]);

  if (invErr) throw new Error(invErr.message);
  if (payErr) throw new Error(payErr.message);

  const totalBilled = (invoices ?? []).reduce((s, i) => s + (i.total ?? 0), 0);
  const totalPaid = (invoices ?? []).reduce((s, i) => s + (i.paid_amount ?? 0), 0);
  const outstandingBalance = (invoices ?? []).reduce(
    (s, i) => s + (i.balance_due ?? 0),
    0
  );

  return {
    summary: { totalBilled, totalPaid, outstandingBalance },
    invoices: invoices ?? [],
    payments: payments ?? [],
  };
}

export async function getMobileProfile(ctx: PatientAuthContext) {
  const supabase = createSupabaseAdminClient();
  const [{ data: patient }, { data: contacts }] = await Promise.all([
    supabase
      .from("patients")
      .select(
        `
        id, patient_code, first_name, last_name, date_of_birth, gender,
        phone, email, address, city, blood_group, medical_history, dental_history,
        registered_branch:branches ( id, name, code, city )
      `
      )
      .eq("id", ctx.patientId)
      .single(),
    supabase
      .from("patient_contacts")
      .select("id, name, relationship, phone, email, is_emergency, is_primary")
      .eq("patient_id", ctx.patientId),
  ]);

  return { patient, contacts: contacts ?? [] };
}

export async function updateMobileProfile(
  ctx: PatientAuthContext,
  input: z.infer<typeof mobileUpdateProfileSchema>,
  meta?: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (input.phone !== undefined) {
    updates.phone = input.phone;
    updates.normalized_phone = normalizePhoneNumber(input.phone);
  }
  if (input.email !== undefined) {
    updates.email = input.email ? input.email.trim().toLowerCase() : null;
  }
  if (input.address !== undefined) updates.address = input.address;
  if (input.city !== undefined) updates.city = input.city;

  const { error } = await supabase
    .from("patients")
    .update(updates)
    .eq("id", ctx.patientId);

  if (error) throw new Error(error.message);

  if (input.emergencyContact) {
    const { data: existingEc } = await supabase
      .from("patient_contacts")
      .select("id")
      .eq("patient_id", ctx.patientId)
      .eq("is_emergency", true)
      .limit(1)
      .maybeSingle();

    if (existingEc) {
      await supabase
        .from("patient_contacts")
        .update({
          name: input.emergencyContact.name,
          relationship: input.emergencyContact.relationship,
          phone: input.emergencyContact.phone,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingEc.id);
    } else {
      await supabase.from("patient_contacts").insert({
        id: crypto.randomUUID(),
        patient_id: ctx.patientId,
        name: input.emergencyContact.name,
        relationship: input.emergencyContact.relationship,
        phone: input.emergencyContact.phone,
        is_emergency: true,
        is_primary: true,
      });
    }
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    action: "MOBILE_PROFILE_UPDATED",
    entityType: "Patient",
    entityId: ctx.patientId,
    summary: "Patient updated permitted contact information via mobile app",
    ipAddress: meta?.ipAddress,
    userAgent: meta?.userAgent,
  });

  return getMobileProfile(ctx);
}

export async function listMobileNotifications(ctx: PatientAuthContext) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("patient_notifications")
    .select("*")
    .eq("patient_id", ctx.patientId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function markMobileNotificationsRead(
  ctx: PatientAuthContext,
  notificationId?: string
) {
  const supabase = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  let query = supabase
    .from("patient_notifications")
    .update({ is_read: true, read_at: nowIso })
    .eq("patient_id", ctx.patientId)
    .eq("is_read", false);

  if (notificationId) {
    query = query.eq("id", notificationId);
  }

  const { error } = await query;
  if (error) throw new Error(error.message);
  return { updated: true };
}

export async function registerMobilePushToken(
  ctx: PatientAuthContext,
  input: z.infer<typeof mobilePushTokenSchema>
) {
  const supabase = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  const { error } = await supabase.from("patient_push_tokens").upsert(
    {
      id: crypto.randomUUID(),
      organization_id: ctx.organizationId,
      patient_id: ctx.patientId,
      expo_push_token: input.expoPushToken,
      platform: input.platform,
      device_id: input.deviceId ?? null,
      is_active: true,
      last_seen_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: "expo_push_token" }
  );

  if (error) throw new Error(error.message);
  return { registered: true };
}

export async function submitMobileFeedback(
  ctx: PatientAuthContext,
  input: z.infer<typeof mobileFeedbackSchema>
) {
  const supabase = createSupabaseAdminClient();

  if (input.appointmentId) {
    const { data: apt } = await supabase
      .from("appointments")
      .select("id")
      .eq("id", input.appointmentId)
      .eq("patient_id", ctx.patientId)
      .maybeSingle();

    if (!apt) {
      throw new ForbiddenError("You can only review your own appointments.");
    }
  }

  const { data, error } = await supabase
    .from("patient_feedback")
    .insert({
      id: crypto.randomUUID(),
      organization_id: ctx.organizationId,
      branch_id: input.branchId ?? null,
      patient_id: ctx.patientId,
      appointment_id: input.appointmentId ?? null,
      doctor_id: input.doctorId ?? null,
      category: input.category,
      rating: input.rating ?? null,
      subject: input.subject ?? null,
      comment: input.comment,
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return data;
}

export async function listMobileFeedback(ctx: PatientAuthContext) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("patient_feedback")
    .select("*")
    .eq("patient_id", ctx.patientId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function deletePatientAccount(
  ctx: PatientAuthContext,
  password: string,
  meta?: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: account, error: fetchErr } = await supabase
    .from("patient_accounts")
    .select("id, password_hash, status")
    .eq("id", ctx.patientAccountId)
    .eq("patient_id", ctx.patientId)
    .maybeSingle();

  if (fetchErr || !account) {
    throw new NotFoundError("Patient account not found.");
  }

  const valid = await verifyPassword(password, account.password_hash);
  if (!valid) {
    throw new ValidationError("Incorrect password. Account was not deleted.");
  }

  const nowIso = new Date().toISOString();
  const revokedPasswordHash = await hashPassword(
    crypto.randomBytes(32).toString("hex")
  );
  const anonymizedPhone = `deleted-${account.id.slice(0, 12)}`;

  await Promise.all([
    supabase
      .from("patient_accounts")
      .update({
        status: "INACTIVE",
        email: null,
        phone: anonymizedPhone,
        normalized_phone: anonymizedPhone,
        password_hash: revokedPasswordHash,
        updated_at: nowIso,
      })
      .eq("id", account.id),
    supabase
      .from("patient_sessions")
      .update({ revoked_at: nowIso })
      .eq("patient_account_id", account.id)
      .is("revoked_at", null),
    supabase
      .from("patient_push_tokens")
      .update({ is_active: false, updated_at: nowIso })
      .eq("patient_id", ctx.patientId),
    recordAuditLog({
      organizationId: ctx.organizationId,
      action: "MOBILE_ACCOUNT_DELETED",
      entityType: "PatientAccount",
      entityId: account.id,
      summary: "Patient deleted their mobile app account via in-app self-service",
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    }),
  ]);

  return { deleted: true };
}

export async function changePatientPassword(
  ctx: PatientAuthContext,
  currentPassword: string,
  newPassword: string,
  meta?: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: account, error: fetchErr } = await supabase
    .from("patient_accounts")
    .select("id, password_hash")
    .eq("id", ctx.patientAccountId)
    .eq("patient_id", ctx.patientId)
    .maybeSingle();

  if (fetchErr || !account) {
    throw new NotFoundError("Patient account not found.");
  }

  const valid = await verifyPassword(currentPassword, account.password_hash);
  if (!valid) {
    throw new ValidationError("Current password is incorrect.");
  }

  const nowIso = new Date().toISOString();
  const nextHash = await hashPassword(newPassword);

  await Promise.all([
    supabase
      .from("patient_accounts")
      .update({
        password_hash: nextHash,
        password_changed_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", account.id),
    supabase
      .from("patient_sessions")
      .update({ revoked_at: nowIso })
      .eq("patient_account_id", account.id)
      .neq("id", ctx.sessionId)
      .is("revoked_at", null),
    recordAuditLog({
      organizationId: ctx.organizationId,
      action: "MOBILE_PASSWORD_CHANGED",
      entityType: "PatientAccount",
      entityId: account.id,
      summary: "Patient changed their mobile account password",
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    }),
  ]);

  return { changed: true };
}

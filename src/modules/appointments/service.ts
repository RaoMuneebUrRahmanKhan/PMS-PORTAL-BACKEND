import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { recordAuditLog, type RequestMeta } from "@/lib/audit";
import {
  assertBranchAccess,
  resolveScopedBranchIds,
  type AuthContext,
} from "@/lib/permissions-core";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { dispatchNotification } from "@/modules/notifications/service";
import type { AppointmentStatus, AppointmentTypeCode } from "@/types/enums";
import {
  DEFAULT_TYPE_DURATIONS,
  isTerminalAppointmentStatus,
  validateStatusTransition,
} from "./status-machine";
import {
  DEFAULT_CLINIC_TIMEZONE,
  generateDayTimeSlots,
  getDayBoundsInTimeZone,
  getDayOfWeekInTimeZone,
  getTimeInMinutesInTimeZone,
  parseHHMM,
} from "./slots";
import type {
  CreateAppointmentInput,
  RescheduleAppointmentInput,
  UpdateAppointmentNotesInput,
  UpdateAppointmentStatusInput,
} from "./schemas";

export interface AppointmentListFilters {
  branchId?: string;
  doctorId?: string;
  patientId?: string;
  status?: AppointmentStatus | "ALL";
  type?: AppointmentTypeCode | "ALL";
  from?: string;
  to?: string;
  search?: string;
}

async function validateDoctorScheduleAndConflicts(params: {
  organizationId: string;
  doctorId: string;
  branchId: string;
  patientId: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  isWalkIn: boolean;
  excludeAppointmentId?: string;
}) {
  const {
    organizationId,
    doctorId,
    branchId,
    patientId,
    scheduledStart,
    scheduledEnd,
    isWalkIn,
    excludeAppointmentId,
  } = params;

  const supabase = createSupabaseAdminClient();

  const { data: doctorBranch } = await supabase
    .from("doctor_branches")
    .select(
      `
      *,
      doctor:doctors ( id, organization_id, first_name, last_name, status ),
      branch:branches ( id, name, timezone )
    `
    )
    .eq("doctor_id", doctorId)
    .eq("branch_id", branchId)
    .maybeSingle();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const doc = doctorBranch?.doctor as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const branch = doctorBranch?.branch as any;

  if (
    !doctorBranch ||
    !doctorBranch.is_active ||
    !doc ||
    doc.organization_id !== organizationId
  ) {
    throw new ValidationError(
      "Selected doctor is not actively assigned to this branch."
    );
  }
  if (doc.status !== "ACTIVE") {
    throw new ValidationError(
      `Dr. ${doc.first_name} ${doc.last_name} is currently ${doc.status.toLowerCase()} and cannot accept appointments.`
    );
  }

  const timeZone = branch?.timezone || DEFAULT_CLINIC_TIMEZONE;

  const { data: activeLeave } = await supabase
    .from("doctor_leaves")
    .select("leave_type")
    .eq("doctor_id", doctorId)
    .eq("status", "APPROVED")
    .or(`branch_id.is.null,branch_id.eq.${branchId}`)
    .lte("start_date", scheduledEnd.toISOString())
    .gte("end_date", scheduledStart.toISOString())
    .limit(1)
    .maybeSingle();

  if (activeLeave) {
    throw new ConflictError(
      `Dr. ${doc.first_name} ${doc.last_name} is on approved ${activeLeave.leave_type.toLowerCase()} leave during the selected date.`
    );
  }

  if (!isWalkIn) {
    const dayOfWeek = getDayOfWeekInTimeZone(scheduledStart, timeZone);
    const { data: schedule } = await supabase
      .from("doctor_schedules")
      .select("*")
      .eq("doctor_id", doctorId)
      .eq("branch_id", branchId)
      .eq("day_of_week", dayOfWeek)
      .maybeSingle();

    if (!schedule || !schedule.is_working) {
      throw new ValidationError(
        `Dr. ${doc.first_name} ${doc.last_name} does not have working hours at ${branch.name} on this day.`
      );
    }

    const startMin = getTimeInMinutesInTimeZone(scheduledStart, timeZone);
    const endMin = getTimeInMinutesInTimeZone(scheduledEnd, timeZone);
    const workStart = parseHHMM(schedule.start_time);
    const workEnd = parseHHMM(schedule.end_time);
    const workStartMin = workStart.hours * 60 + workStart.minutes;
    const workEndMin = workEnd.hours * 60 + workEnd.minutes;

    if (startMin < workStartMin || endMin > workEndMin) {
      throw new ValidationError(
        `Selected slot is outside Dr. ${doc.first_name} ${doc.last_name}'s ${branch.name} hours (${schedule.start_time} – ${schedule.end_time}).`
      );
    }

    if (schedule.break_start_time && schedule.break_end_time) {
      const bStart = parseHHMM(schedule.break_start_time);
      const bEnd = parseHHMM(schedule.break_end_time);
      const bStartMin = bStart.hours * 60 + bStart.minutes;
      const bEndMin = bEnd.hours * 60 + bEnd.minutes;
      if (startMin < bEndMin && endMin > bStartMin) {
        throw new ConflictError(
          `Selected time overlaps the doctor's scheduled break (${schedule.break_start_time} – ${schedule.break_end_time}).`
        );
      }
    }
  }

  // Check doctor double-booking across all branches
  let docConflictQuery = supabase
    .from("appointments")
    .select("appointment_code, branch:branches ( name )")
    .eq("organization_id", organizationId)
    .eq("doctor_id", doctorId)
    .not("status", "in", '("CANCELLED","NO_SHOW")')
    .lt("scheduled_start", scheduledEnd.toISOString())
    .gt("scheduled_end", scheduledStart.toISOString())
    .limit(1);

  if (excludeAppointmentId) {
    docConflictQuery = docConflictQuery.neq("id", excludeAppointmentId);
  }

  const { data: doctorConflict } = await docConflictQuery.maybeSingle();
  if (doctorConflict) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const conflictBranch = (doctorConflict.branch as any)?.name ?? "another branch";
    throw new ConflictError(
      `Double-booking prevented: Dr. ${doc.first_name} ${doc.last_name} already has appointment ${doctorConflict.appointment_code} (${conflictBranch}) overlapping this time slot.`
    );
  }

  let patConflictQuery = supabase
    .from("appointments")
    .select("appointment_code")
    .eq("organization_id", organizationId)
    .eq("patient_id", patientId)
    .not("status", "in", '("CANCELLED","NO_SHOW")')
    .lt("scheduled_start", scheduledEnd.toISOString())
    .gt("scheduled_end", scheduledStart.toISOString())
    .limit(1);

  if (excludeAppointmentId) {
    patConflictQuery = patConflictQuery.neq("id", excludeAppointmentId);
  }

  const { data: patientConflict } = await patConflictQuery.maybeSingle();
  if (patientConflict) {
    throw new ConflictError(
      `Patient already has an overlapping appointment (${patientConflict.appointment_code}) during this time slot.`
    );
  }

  return { doctorBranch, doc, branch };
}

export async function getAvailableSlots(
  ctx: AuthContext,
  params: {
    doctorId: string;
    branchId: string;
    date: string; // YYYY-MM-DD
    durationMinutes?: number;
    excludeAppointmentId?: string;
  }
) {
  await assertBranchAccess(ctx, params.branchId);

  const [year, month, day] = params.date.split("-").map(Number);
  if (!year || !month || !day) {
    throw new ValidationError("Date must be in YYYY-MM-DD format.");
  }

  const supabase = createSupabaseAdminClient();
  const { data: doctorBranch } = await supabase
    .from("doctor_branches")
    .select(
      `
      *,
      doctor:doctors ( id, status ),
      branch:branches ( id, timezone )
    `
    )
    .eq("doctor_id", params.doctorId)
    .eq("branch_id", params.branchId)
    .maybeSingle();

  if (!doctorBranch || !doctorBranch.is_active) {
    throw new NotFoundError("Doctor is not assigned to the selected branch.");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const doc = doctorBranch.doctor as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const branch = doctorBranch.branch as any;

  const timeZone = branch?.timezone || DEFAULT_CLINIC_TIMEZONE;
  const { dayStart, dayEnd, dayOfWeek } = getDayBoundsInTimeZone(
    params.date,
    timeZone
  );

  let bookingsQuery = supabase
    .from("appointments")
    .select(
      `
      id,
      appointment_code,
      scheduled_start,
      scheduled_end,
      patient:patients ( first_name, last_name )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .eq("doctor_id", params.doctorId)
    .not("status", "in", '("CANCELLED","NO_SHOW")')
    .lt("scheduled_start", dayEnd.toISOString())
    .gt("scheduled_end", dayStart.toISOString());

  if (params.excludeAppointmentId) {
    bookingsQuery = bookingsQuery.neq("id", params.excludeAppointmentId);
  }

  const [{ data: schedule }, { data: activeLeave }, { data: bookings }] =
    await Promise.all([
      supabase
        .from("doctor_schedules")
        .select("*")
        .eq("doctor_id", params.doctorId)
        .eq("branch_id", params.branchId)
        .eq("day_of_week", dayOfWeek)
        .maybeSingle(),
      supabase
        .from("doctor_leaves")
        .select("reason")
        .eq("doctor_id", params.doctorId)
        .eq("status", "APPROVED")
        .or(`branch_id.is.null,branch_id.eq.${params.branchId}`)
        .lte("start_date", dayEnd.toISOString())
        .gte("end_date", dayStart.toISOString())
        .limit(1)
        .maybeSingle(),
      bookingsQuery,
    ]);

  const slots = generateDayTimeSlots({
    dateStr: params.date,
    timeZone,
    schedule: schedule
      ? {
          isWorking: schedule.is_working,
          startTime: schedule.start_time,
          endTime: schedule.end_time,
          breakStartTime: schedule.break_start_time,
          breakEndTime: schedule.break_end_time,
          slotDurationMinutes: schedule.slot_duration_minutes,
        }
      : null,
    durationMinutes: params.durationMinutes ?? doctorBranch.slot_duration_minutes,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    occupied: (bookings ?? []).map((b: any) => ({
      id: b.id,
      appointmentCode: b.appointment_code,
      patientName: b.patient
        ? `${b.patient.first_name} ${b.patient.last_name}`
        : undefined,
      start: new Date(b.scheduled_start),
      end: new Date(b.scheduled_end),
    })),
    isOnLeave: Boolean(activeLeave) || doc?.status !== "ACTIVE",
  });

  return {
    date: params.date,
    branchId: params.branchId,
    doctorId: params.doctorId,
    consultationFee: doctorBranch.consultation_fee,
    isWorkingDay: Boolean(schedule?.is_working),
    isOnLeave: Boolean(activeLeave),
    leaveReason: activeLeave?.reason ?? null,
    schedule: schedule
      ? {
          startTime: schedule.start_time,
          endTime: schedule.end_time,
          breakStartTime: schedule.break_start_time,
          breakEndTime: schedule.break_end_time,
          slotDurationMinutes: schedule.slot_duration_minutes,
        }
      : null,
    slots,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapAppointmentRow(a: any) {
  return {
    id: a.id,
    organizationId: a.organization_id,
    appointmentCode: a.appointment_code,
    branchId: a.branch_id,
    patientId: a.patient_id,
    doctorId: a.doctor_id,
    appointmentTypeId: a.appointment_type_id,
    type: a.type as AppointmentTypeCode,
    status: a.status as AppointmentStatus,
    isWalkIn: a.is_walk_in,
    scheduledStart: new Date(a.scheduled_start),
    scheduledEnd: new Date(a.scheduled_end),
    durationMinutes: a.duration_minutes,
    reason: a.reason,
    notes: a.notes,
    cancellationReason: a.cancellation_reason,
    cancelledAt: a.cancelled_at ? new Date(a.cancelled_at) : null,
    cancelledById: a.cancelled_by_id,
    checkedInAt: a.checked_in_at ? new Date(a.checked_in_at) : null,
    completedAt: a.completed_at ? new Date(a.completed_at) : null,
    createdById: a.created_by_id,
    createdAt: new Date(a.created_at),
    updatedAt: new Date(a.updated_at),
    branch: a.branch,
    patient: a.patient
      ? {
          id: String(a.patient.id),
          patientCode: String(a.patient.patient_code),
          firstName: String(a.patient.first_name),
          lastName: String(a.patient.last_name),
          phone: String(a.patient.phone),
          email: a.patient.email ?? null,
        }
      : {
          id: "",
          patientCode: "",
          firstName: "",
          lastName: "",
          phone: "",
          email: null,
        },
    doctor: a.doctor
      ? {
          id: String(a.doctor.id),
          doctorCode: String(a.doctor.doctor_code),
          firstName: String(a.doctor.first_name),
          lastName: String(a.doctor.last_name),
          specialization: String(a.doctor.specialization),
        }
      : {
          id: "",
          doctorCode: "",
          firstName: "",
          lastName: "",
          specialization: "",
        },
    statusHistory: (
      (a.appointment_status_history ?? []) as Array<{
        id: string;
        from_status: AppointmentStatus | null;
        to_status: AppointmentStatus;
        reason: string | null;
        created_at: string;
        changed_by: {
          first_name: string;
          last_name: string;
          employee_code: string;
        } | null;
      }>
    )
      .sort(
        (x, y) =>
          new Date(y.created_at).getTime() - new Date(x.created_at).getTime()
      )
      .slice(0, 10)
      .map((sh) => ({
        id: sh.id,
        fromStatus: sh.from_status,
        toStatus: sh.to_status,
        reason: sh.reason,
        createdAt: new Date(sh.created_at),
        changedBy: sh.changed_by
          ? {
              firstName: sh.changed_by.first_name,
              lastName: sh.changed_by.last_name,
              employeeCode: sh.changed_by.employee_code,
            }
          : null,
      })),
    patientName: a.patient
      ? `${a.patient.first_name} ${a.patient.last_name}`
      : "",
    doctorName: a.doctor
      ? `Dr. ${a.doctor.first_name} ${a.doctor.last_name}`
      : "",
  };
}

export async function listAppointments(
  ctx: AuthContext,
  filters: AppointmentListFilters = {}
) {
  const scopedBranchIds = resolveScopedBranchIds(
    ctx,
    filters.branchId && filters.branchId !== "ALL" ? filters.branchId : undefined
  );

  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("appointments")
    .select(
      `
      *,
      branch:branches ( id, code, name, city ),
      patient:patients ( id, patient_code, first_name, last_name, phone ),
      doctor:doctors ( id, doctor_code, first_name, last_name, specialization ),
      appointment_status_history (
        id,
        from_status,
        to_status,
        reason,
        created_at,
        changed_by:users ( first_name, last_name, employee_code )
      )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("scheduled_start", { ascending: true })
    .limit(300);

  if (scopedBranchIds !== null) {
    if (scopedBranchIds.length === 0) return [];
    query = query.in("branch_id", scopedBranchIds);
  }

  if (filters.doctorId && filters.doctorId !== "ALL") {
    query = query.eq("doctor_id", filters.doctorId);
  }
  if (filters.patientId) {
    query = query.eq("patient_id", filters.patientId);
  }
  if (filters.status && filters.status !== "ALL") {
    query = query.eq("status", filters.status);
  }
  if (filters.type && filters.type !== "ALL") {
    query = query.eq("type", filters.type);
  }
  if (filters.from) {
    query = query.gte("scheduled_start", new Date(filters.from).toISOString());
  }
  if (filters.to) {
    query = query.lte("scheduled_start", new Date(filters.to).toISOString());
  }

  const { data: rows, error } = await query;
  if (error) {
    throw new Error(`Failed to list appointments: ${error.message}`);
  }

  let mapped = (rows ?? []).map(mapAppointmentRow);
  if (filters.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    mapped = mapped.filter(
      (a) =>
        a.appointmentCode.toLowerCase().includes(q) ||
        (a.reason ?? "").toLowerCase().includes(q) ||
        a.patientName.toLowerCase().includes(q) ||
        (a.patient?.patientCode ?? "").toLowerCase().includes(q) ||
        a.doctorName.toLowerCase().includes(q)
    );
  }

  return mapped;
}

export async function getAppointmentById(
  ctx: AuthContext,
  appointmentId: string
) {
  const supabase = createSupabaseAdminClient();
  const { data: apt } = await supabase
    .from("appointments")
    .select(
      `
      *,
      branch:branches ( id, code, name, city ),
      patient:patients ( id, patient_code, first_name, last_name, phone, email ),
      doctor:doctors ( id, doctor_code, first_name, last_name, specialization ),
      appointment_status_history (
        id,
        from_status,
        to_status,
        reason,
        created_at,
        changed_by:users ( first_name, last_name, employee_code )
      )
    `
    )
    .eq("id", appointmentId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!apt) {
    throw new NotFoundError("Appointment not found.");
  }

  await assertBranchAccess(ctx, apt.branch_id);
  return mapAppointmentRow(apt);
}

export async function createAppointment(
  ctx: AuthContext,
  input: CreateAppointmentInput,
  meta: RequestMeta
) {
  await assertBranchAccess(ctx, input.branchId);

  const scheduledStart = new Date(input.scheduledStart);
  if (Number.isNaN(scheduledStart.getTime())) {
    throw new ValidationError("Invalid appointment start time.");
  }

  const supabase = createSupabaseAdminClient();
  const { data: appointmentType } = await supabase
    .from("appointment_types")
    .select("id, default_duration_minutes")
    .eq("organization_id", ctx.organizationId)
    .eq("code", input.type)
    .maybeSingle();

  const durationMinutes =
    input.durationMinutes ??
    appointmentType?.default_duration_minutes ??
    DEFAULT_TYPE_DURATIONS[input.type] ??
    30;

  const scheduledEnd = new Date(
    scheduledStart.getTime() + durationMinutes * 60_000
  );

  const { data: patient } = await supabase
    .from("patients")
    .select("id, first_name, last_name, status, registered_branch_id")
    .eq("id", input.patientId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!patient) {
    throw new NotFoundError("Selected patient does not exist.");
  }
  if (patient.status !== "ACTIVE") {
    throw new ValidationError(
      "Cannot book an appointment for an inactive patient. Reactivate the patient first."
    );
  }

  const { doc, branch } = await validateDoctorScheduleAndConflicts({
    organizationId: ctx.organizationId,
    doctorId: input.doctorId,
    branchId: input.branchId,
    patientId: input.patientId,
    scheduledStart,
    scheduledEnd,
    isWalkIn: input.isWalkIn,
  });

  const aptId = crypto.randomUUID();
  const { data: appointmentCode, error: rpcError } = await supabase.rpc(
    "book_appointment_atomic",
    {
      p_id: aptId,
      p_organization_id: ctx.organizationId,
      p_branch_id: input.branchId,
      p_patient_id: input.patientId,
      p_doctor_id: input.doctorId,
      p_appointment_type_id: appointmentType?.id ?? null,
      p_type: input.type,
      p_is_walk_in: input.isWalkIn,
      p_scheduled_start: scheduledStart.toISOString(),
      p_scheduled_end: scheduledEnd.toISOString(),
      p_duration_minutes: durationMinutes,
      p_reason: input.reason || null,
      p_notes: input.notes || null,
      p_created_by_id: ctx.userId,
    }
  );

  if (rpcError || !appointmentCode) {
    if (rpcError?.message?.includes("CONFLICT:")) {
      throw new ConflictError(rpcError.message.replace(/^CONFLICT:\s*/, ""));
    }
    throw new Error(`Failed to book appointment: ${rpcError?.message}`);
  }

  const nowIso = new Date().toISOString();
  if (input.isWalkIn) {
    await supabase
      .from("appointments")
      .update({
        status: "CHECKED_IN",
        checked_in_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", aptId);

    await supabase.from("appointment_status_history").insert({
      id: crypto.randomUUID(),
      appointment_id: aptId,
      from_status: "SCHEDULED",
      to_status: "CHECKED_IN",
      reason: "Walk-in appointment registered",
      changed_by_id: ctx.userId,
    });
  }

  await supabase.from("patient_branch_access").upsert(
    {
      id: crypto.randomUUID(),
      patient_id: input.patientId,
      branch_id: input.branchId,
      is_home_branch: patient.registered_branch_id === input.branchId,
      last_visit_at: nowIso,
    },
    { onConflict: "patient_id,branch_id" }
  );

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: input.isWalkIn
      ? "WALKIN_APPOINTMENT_CREATED"
      : "APPOINTMENT_CREATED",
    entityType: "Appointment",
    entityId: aptId,
    summary: `Booked ${appointmentCode} for ${patient.first_name} ${patient.last_name} with Dr. ${doc.first_name} ${doc.last_name} at ${branch.name}`,
    newValues: {
      appointmentCode,
      patientId: patient.id,
      doctorId: input.doctorId,
      branchId: input.branchId,
      scheduledStart: scheduledStart.toISOString(),
      scheduledEnd: scheduledEnd.toISOString(),
      type: input.type,
      isWalkIn: input.isWalkIn,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  // Best-effort booking confirmation notifications (WhatsApp + Email if patient has email)
  void dispatchNotification(
    ctx,
    {
      patientId: patient.id,
      branchId: input.branchId,
      appointmentId: aptId,
      channel: "WHATSAPP",
      templateCode: "APPOINTMENT_CONFIRMATION",
    },
    meta
  ).catch(() => {});
  void dispatchNotification(
    ctx,
    {
      patientId: patient.id,
      branchId: input.branchId,
      appointmentId: aptId,
      channel: "EMAIL",
      templateCode: "APPOINTMENT_CONFIRMATION",
    },
    meta
  ).catch(() => {});

  return getAppointmentById(ctx, aptId);
}

export async function rescheduleAppointment(
  ctx: AuthContext,
  appointmentId: string,
  input: RescheduleAppointmentInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("appointments")
    .select("*, patient:patients ( first_name, last_name )")
    .eq("id", appointmentId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Appointment not found.");
  }

  await assertBranchAccess(ctx, existing.branch_id);

  if (isTerminalAppointmentStatus(existing.status)) {
    throw new ValidationError(
      `Cannot reschedule an appointment in "${existing.status}" status.`
    );
  }

  const newStart = new Date(input.scheduledStart);
  const newDuration = input.durationMinutes ?? existing.duration_minutes;
  const newEnd = new Date(newStart.getTime() + newDuration * 60_000);
  const targetDoctorId = input.doctorId ?? existing.doctor_id;

  await validateDoctorScheduleAndConflicts({
    organizationId: ctx.organizationId,
    doctorId: targetDoctorId,
    branchId: existing.branch_id,
    patientId: existing.patient_id,
    scheduledStart: newStart,
    scheduledEnd: newEnd,
    isWalkIn: false,
    excludeAppointmentId: existing.id,
  });

  const nextStatus: AppointmentStatus =
    existing.status === "CONFIRMED" ? "SCHEDULED" : existing.status;

  const { data: updated, error } = await supabase
    .from("appointments")
    .update({
      doctor_id: targetDoctorId,
      scheduled_start: newStart.toISOString(),
      scheduled_end: newEnd.toISOString(),
      duration_minutes: newDuration,
      status: nextStatus,
      updated_at: new Date().toISOString(),
    })
    .eq("id", appointmentId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to reschedule appointment: ${error?.message}`);
  }

  await supabase.from("appointment_status_history").insert({
    id: crypto.randomUUID(),
    appointment_id: appointmentId,
    from_status: existing.status,
    to_status: nextStatus,
    reason: input.reason
      ? `Rescheduled: ${input.reason}`
      : "Appointment rescheduled to new time slot",
    changed_by_id: ctx.userId,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pat = existing.patient as any;
  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: existing.branch_id,
    actorUserId: ctx.userId,
    action: "APPOINTMENT_RESCHEDULED",
    entityType: "Appointment",
    entityId: appointmentId,
    summary: `Rescheduled ${existing.appointment_code} for ${pat?.first_name ?? ""} ${pat?.last_name ?? ""}`.trim(),
    previousValues: {
      scheduledStart: existing.scheduled_start,
      scheduledEnd: existing.scheduled_end,
      doctorId: existing.doctor_id,
    },
    newValues: {
      scheduledStart: newStart.toISOString(),
      scheduledEnd: newEnd.toISOString(),
      doctorId: targetDoctorId,
      reason: input.reason || null,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return getAppointmentById(ctx, appointmentId);
}

export async function transitionAppointmentStatus(
  ctx: AuthContext,
  appointmentId: string,
  input: UpdateAppointmentStatusInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("appointments")
    .select("*, patient:patients ( first_name, last_name )")
    .eq("id", appointmentId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Appointment not found.");
  }

  await assertBranchAccess(ctx, existing.branch_id);

  validateStatusTransition(
    existing.status,
    input.status,
    input.cancellationReason
  );

  const nowIso = new Date().toISOString();
  const updatePayload: Record<string, unknown> = {
    status: input.status,
    updated_at: nowIso,
  };
  if (input.status === "CHECKED_IN") updatePayload.checked_in_at = nowIso;
  if (input.status === "COMPLETED") updatePayload.completed_at = nowIso;
  if (input.status === "CANCELLED") {
    updatePayload.cancelled_at = nowIso;
    updatePayload.cancelled_by_id = ctx.userId;
    updatePayload.cancellation_reason =
      input.cancellationReason?.trim() || null;
  }

  const { data: updated, error } = await supabase
    .from("appointments")
    .update(updatePayload)
    .eq("id", appointmentId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to update appointment status: ${error?.message}`);
  }

  await supabase.from("appointment_status_history").insert({
    id: crypto.randomUUID(),
    appointment_id: appointmentId,
    from_status: existing.status,
    to_status: input.status,
    reason:
      input.status === "CANCELLED"
        ? input.cancellationReason
        : input.reason || null,
    changed_by_id: ctx.userId,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pat = existing.patient as any;
  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: existing.branch_id,
    actorUserId: ctx.userId,
    action:
      input.status === "CANCELLED"
        ? "APPOINTMENT_CANCELLED"
        : "APPOINTMENT_STATUS_CHANGED",
    entityType: "Appointment",
    entityId: appointmentId,
    summary: `Changed ${existing.appointment_code} (${pat?.first_name ?? ""} ${pat?.last_name ?? ""}) from ${existing.status} to ${input.status}`,
    previousValues: { status: existing.status },
    newValues: {
      status: input.status,
      cancellationReason:
        input.status === "CANCELLED" ? input.cancellationReason : undefined,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  if (input.status === "COMPLETED") {
    void dispatchNotification(
      ctx,
      {
        patientId: existing.patient_id,
        branchId: existing.branch_id,
        appointmentId,
        channel: "WHATSAPP",
        templateCode: "FOLLOW_UP",
      },
      meta
    ).catch(() => {});
    void dispatchNotification(
      ctx,
      {
        patientId: existing.patient_id,
        branchId: existing.branch_id,
        appointmentId,
        channel: "EMAIL",
        templateCode: "FOLLOW_UP",
      },
      meta
    ).catch(() => {});
  }

  return getAppointmentById(ctx, appointmentId);
}

export async function updateAppointmentNotes(
  ctx: AuthContext,
  appointmentId: string,
  input: UpdateAppointmentNotesInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("appointments")
    .select("id, branch_id, appointment_code")
    .eq("id", appointmentId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Appointment not found.");
  }
  await assertBranchAccess(ctx, existing.branch_id);

  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (input.reason !== undefined) updatePayload.reason = input.reason || null;
  if (input.notes !== undefined) updatePayload.notes = input.notes || null;
  if (input.type !== undefined) updatePayload.type = input.type;

  const { data: updated, error } = await supabase
    .from("appointments")
    .update(updatePayload)
    .eq("id", appointmentId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to update appointment notes: ${error?.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: existing.branch_id,
    actorUserId: ctx.userId,
    action: "APPOINTMENT_UPDATED",
    entityType: "Appointment",
    entityId: appointmentId,
    summary: `Updated notes/details on appointment ${existing.appointment_code}`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return getAppointmentById(ctx, appointmentId);
}

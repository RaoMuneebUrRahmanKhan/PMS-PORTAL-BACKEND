import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { nextSequenceCode, recordAuditLog, type RequestMeta } from "@/lib/audit";
import {
  assertBranchAccess,
  canAccessBranch,
  resolveScopedBranchIds,
  type AuthContext,
} from "@/lib/permissions-core";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import type { DoctorStatus, LeaveStatus, LeaveType } from "@/types/enums";
import type {
  CreateDoctorInput,
  CreateDoctorLeaveInput,
  UpdateDoctorInput,
  UpsertSchedulesInput,
} from "./schemas";

export interface DoctorListFilters {
  search?: string;
  branchId?: string;
  specialization?: string;
  status?: "ALL" | DoctorStatus;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapDoctorRow(d: any) {
  return {
    id: d.id,
    organizationId: d.organization_id,
    userId: d.user_id,
    doctorCode: d.doctor_code,
    firstName: d.first_name,
    lastName: d.last_name,
    email: d.email,
    phone: d.phone,
    qualifications: d.qualifications,
    specialization: d.specialization,
    licenseNumber: d.license_number,
    experienceYears: d.experience_years,
    defaultConsultationFee: d.default_consultation_fee,
    bio: d.bio,
    status: d.status as DoctorStatus,
    createdAt: new Date(d.created_at),
    updatedAt: new Date(d.updated_at),
  };
}

export async function listDoctors(
  ctx: AuthContext,
  filters: DoctorListFilters = {}
) {
  const scopedBranchIds = resolveScopedBranchIds(
    ctx,
    filters.branchId && filters.branchId !== "ALL" ? filters.branchId : undefined
  );

  const supabase = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  let query = supabase
    .from("doctors")
    .select(
      `
      *,
      doctor_branches (
        branch_id,
        consultation_fee,
        slot_duration_minutes,
        is_primary,
        is_active,
        created_at,
        branch:branches ( id, code, name, city )
      ),
      doctor_schedules (
        branch_id,
        day_of_week,
        start_time,
        end_time,
        is_working
      ),
      doctor_leaves (
        id,
        branch_id,
        start_date,
        end_date,
        leave_type,
        status,
        reason
      )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("status", { ascending: true })
    .order("first_name", { ascending: true });

  if (filters.status && filters.status !== "ALL") {
    query = query.eq("status", filters.status);
  }
  if (filters.specialization && filters.specialization !== "ALL") {
    query = query.ilike("specialization", filters.specialization);
  }
  if (filters.search?.trim()) {
    const q = filters.search.trim();
    query = query.or(
      `first_name.ilike.%${q}%,last_name.ilike.%${q}%,doctor_code.ilike.%${q}%,specialization.ilike.%${q}%,qualifications.ilike.%${q}%,email.ilike.%${q}%`
    );
  }

  const [{ data: doctorsRaw, error }, { data: upcomingApts }] =
    await Promise.all([
      query,
      supabase
        .from("appointments")
        .select("doctor_id")
        .eq("organization_id", ctx.organizationId)
        .gte("scheduled_start", nowIso)
        .not("status", "in", '("CANCELLED","NO_SHOW")'),
    ]);

  if (error) {
    throw new Error(`Failed to list doctors: ${error.message}`);
  }

  const aptCountMap = new Map<string, number>();
  for (const a of upcomingApts ?? []) {
    aptCountMap.set(a.doctor_id, (aptCountMap.get(a.doctor_id) ?? 0) + 1);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filtered = (doctorsRaw ?? []).filter((d: any) => {
    if (scopedBranchIds === null) return true;
    return (d.doctor_branches ?? []).some(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (db: any) => db.is_active && scopedBranchIds.includes(db.branch_id)
    );
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return filtered.map((d: any) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const activeBranches = ((d.doctor_branches ?? []) as any[])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((db: any) => db.is_active)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .sort((a: any, b: any) => Number(b.is_primary) - Number(a.is_primary));

    const workingSchedules = (d.doctor_schedules ?? []).filter(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (s: any) => s.is_working
    );

    const upcomingLeaves = (d.doctor_leaves ?? [])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((l: any) => l.status === "APPROVED" && l.end_date >= nowIso)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .sort((a: any, b: any) => a.start_date.localeCompare(b.start_date))
      .slice(0, 3)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((l: any) => ({
        id: l.id,
        branchId: l.branch_id,
        startDate: new Date(l.start_date),
        endDate: new Date(l.end_date),
        leaveType: l.leave_type as LeaveType,
        status: l.status as LeaveStatus,
        reason: l.reason,
      }));

    return {
      id: d.id,
      doctorCode: d.doctor_code,
      firstName: d.first_name,
      lastName: d.last_name,
      fullName: `Dr. ${d.first_name} ${d.last_name}`,
      email: d.email,
      phone: d.phone,
      qualifications: d.qualifications,
      specialization: d.specialization,
      licenseNumber: d.license_number,
      experienceYears: d.experience_years,
      defaultConsultationFee: d.default_consultation_fee,
      bio: d.bio,
      status: d.status as DoctorStatus,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      branches: activeBranches.map((db: any): {
        id: string;
        code: string;
        name: string;
        city: string;
        consultationFee: number;
        slotDurationMinutes: number;
        isPrimary: boolean;
      } => ({
        id: db.branch.id,
        code: db.branch.code,
        name: db.branch.name,
        city: db.branch.city,
        consultationFee: db.consultation_fee,
        slotDurationMinutes: db.slot_duration_minutes,
        isPrimary: db.is_primary,
      })),
      workingDaysCount: workingSchedules.length,
      upcomingLeaves,
      upcomingAppointmentsCount: aptCountMap.get(d.id) ?? 0,
    };
  });
}

export async function getDoctorById(ctx: AuthContext, doctorId: string) {
  const supabase = createSupabaseAdminClient();
  const sevenDaysAgoIso = new Date(
    Date.now() - 7 * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: doctor } = await supabase
    .from("doctors")
    .select(
      `
      *,
      doctor_branches (
        *,
        branch:branches ( id, code, name, city )
      ),
      doctor_schedules ( * ),
      doctor_leaves (
        *,
        branch:branches ( id, code, name )
      )
    `
    )
    .eq("id", doctorId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!doctor) {
    throw new NotFoundError("Doctor profile not found.");
  }

  if (!ctx.allBranchesAccess && !ctx.isSuperAdmin) {
    const authorized = (doctor.doctor_branches ?? []).some(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (db: any) => db.is_active && canAccessBranch(ctx, db.branch_id)
    );
    if (!authorized) {
      throw new ForbiddenError(
        "You cannot view doctor profiles outside your authorized branches."
      );
    }
  }

  const { data: aptsRaw } = await supabase
    .from("appointments")
    .select(
      `
      *,
      branch:branches ( id, code, name ),
      patient:patients ( id, patient_code, first_name, last_name, phone )
    `
    )
    .eq("doctor_id", doctorId)
    .gte("scheduled_start", sevenDaysAgoIso)
    .order("scheduled_start", { ascending: true })
    .limit(30);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const doctorBranches = ((doctor.doctor_branches ?? []) as any[])
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((db) => ({
      id: db.id,
      doctorId: db.doctor_id,
      branchId: db.branch_id,
      consultationFee: db.consultation_fee,
      slotDurationMinutes: db.slot_duration_minutes,
      isPrimary: db.is_primary,
      isActive: db.is_active,
      branch: db.branch,
    }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const schedules = ((doctor.doctor_schedules ?? []) as any[])
    .sort(
      (a, b) =>
        a.branch_id.localeCompare(b.branch_id) || a.day_of_week - b.day_of_week
    )
    .map((s) => ({
      id: s.id,
      doctorId: s.doctor_id,
      branchId: s.branch_id,
      dayOfWeek: s.day_of_week,
      isWorking: s.is_working,
      startTime: s.start_time,
      endTime: s.end_time,
      breakStartTime: s.break_start_time,
      breakEndTime: s.break_end_time,
      slotDurationMinutes: s.slot_duration_minutes,
    }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const leaves = ((doctor.doctor_leaves ?? []) as any[])
    .sort((a, b) => b.start_date.localeCompare(a.start_date))
    .slice(0, 25)
    .map((l) => ({
      id: l.id,
      branchId: l.branch_id,
      startDate: new Date(l.start_date),
      endDate: new Date(l.end_date),
      leaveType: l.leave_type as LeaveType,
      status: l.status as LeaveStatus,
      reason: l.reason,
      branch: l.branch,
    }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const appointments = ((aptsRaw ?? []) as any[])
    .filter((a) => canAccessBranch(ctx, a.branch_id))
    .map((a) => ({
      id: a.id,
      appointmentCode: a.appointment_code,
      branchId: a.branch_id,
      type: a.type,
      status: a.status,
      scheduledStart: new Date(a.scheduled_start),
      scheduledEnd: new Date(a.scheduled_end),
      durationMinutes: a.duration_minutes,
      reason: a.reason,
      branch: a.branch,
      patient: a.patient
        ? {
            id: String(a.patient.id),
            patientCode: String(a.patient.patient_code),
            firstName: String(a.patient.first_name),
            lastName: String(a.patient.last_name),
            phone: String(a.patient.phone),
          }
        : {
            id: "",
            patientCode: "",
            firstName: "",
            lastName: "",
            phone: "",
          },
    }));

  return {
    ...mapDoctorRow(doctor),
    fullName: `Dr. ${doctor.first_name} ${doctor.last_name}`,
    doctorBranches,
    schedules,
    leaves,
    appointments,
  };
}

export async function createDoctor(
  ctx: AuthContext,
  input: CreateDoctorInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const normalizedEmail = input.email.toLowerCase();

  const { data: existing } = await supabase
    .from("doctors")
    .select("id")
    .eq("organization_id", ctx.organizationId)
    .eq("email", normalizedEmail)
    .maybeSingle();

  if (existing) {
    throw new ConflictError(
      `A doctor with email "${normalizedEmail}" already exists.`
    );
  }

  for (const b of input.branches) {
    await assertBranchAccess(ctx, b.branchId);
  }

  const branchIds = Array.from(new Set(input.branches.map((b) => b.branchId)));
  const { data: validBranches } = await supabase
    .from("branches")
    .select("id")
    .in("id", branchIds)
    .eq("organization_id", ctx.organizationId);

  if ((validBranches ?? []).length !== branchIds.length) {
    throw new ValidationError("One or more selected branches do not exist.");
  }

  const doctorCode = await nextSequenceCode(
    ctx.organizationId,
    "DOCTOR",
    "DOC",
    4
  );

  const doctorId = crypto.randomUUID();
  const { data: created, error } = await supabase
    .from("doctors")
    .insert({
      id: doctorId,
      organization_id: ctx.organizationId,
      doctor_code: doctorCode,
      first_name: input.firstName,
      last_name: input.lastName,
      email: normalizedEmail,
      phone: input.phone,
      qualifications: input.qualifications,
      specialization: input.specialization,
      license_number: input.licenseNumber || null,
      experience_years: input.experienceYears ?? null,
      default_consultation_fee: input.defaultConsultationFee,
      bio: input.bio || null,
      status: input.status,
    })
    .select()
    .single();

  if (error || !created) {
    throw new Error(`Failed to create doctor: ${error?.message}`);
  }

  const hasPrimary = input.branches.some((b) => b.isPrimary);
  await supabase.from("doctor_branches").insert(
    input.branches.map((b, i) => ({
      id: crypto.randomUUID(),
      doctor_id: created.id,
      branch_id: b.branchId,
      consultation_fee: b.consultationFee,
      slot_duration_minutes: b.slotDurationMinutes,
      is_primary: hasPrimary ? b.isPrimary : i === 0,
      is_active: b.isActive,
    }))
  );

  const scheduleRows = input.branches.flatMap((b) =>
    [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      id: crypto.randomUUID(),
      doctor_id: created.id,
      branch_id: b.branchId,
      day_of_week: dayOfWeek,
      is_working: true,
      start_time: "09:00",
      end_time: "17:00",
      break_start_time: "13:00",
      break_end_time: "14:00",
      slot_duration_minutes: b.slotDurationMinutes,
    }))
  );
  if (scheduleRows.length > 0) {
    await supabase.from("doctor_schedules").insert(scheduleRows);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branches[0].branchId,
    actorUserId: ctx.userId,
    action: "DOCTOR_CREATED",
    entityType: "Doctor",
    entityId: created.id,
    summary: `Registered Dr. ${created.first_name} ${created.last_name} (${doctorCode}) — ${created.specialization}`,
    newValues: {
      doctorCode,
      email: normalizedEmail,
      specialization: created.specialization,
      branches: input.branches.map((b) => ({
        branchId: b.branchId,
        fee: b.consultationFee,
      })),
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapDoctorRow(created);
}

export async function updateDoctor(
  ctx: AuthContext,
  doctorId: string,
  input: UpdateDoctorInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("doctors")
    .select("*, doctor_branches ( branch_id )")
    .eq("id", doctorId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Doctor profile not found.");
  }

  if (!ctx.allBranchesAccess && !ctx.isSuperAdmin) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const allowed = (existing.doctor_branches ?? []).some((db: any) =>
      canAccessBranch(ctx, db.branch_id)
    );
    if (!allowed) {
      throw new ForbiddenError(
        "You cannot edit doctors outside your authorized branches."
      );
    }
  }

  if (input.branches) {
    for (const b of input.branches) {
      await assertBranchAccess(ctx, b.branchId);
    }
  }

  const nowIso = new Date().toISOString();
  const updatePayload: Record<string, unknown> = { updated_at: nowIso };
  if (input.firstName !== undefined) updatePayload.first_name = input.firstName;
  if (input.lastName !== undefined) updatePayload.last_name = input.lastName;
  if (input.email !== undefined) updatePayload.email = input.email.toLowerCase();
  if (input.phone !== undefined) updatePayload.phone = input.phone;
  if (input.qualifications !== undefined) updatePayload.qualifications = input.qualifications;
  if (input.specialization !== undefined) updatePayload.specialization = input.specialization;
  if (input.licenseNumber !== undefined) updatePayload.license_number = input.licenseNumber || null;
  if (input.experienceYears !== undefined) updatePayload.experience_years = input.experienceYears;
  if (input.defaultConsultationFee !== undefined) {
    updatePayload.default_consultation_fee = input.defaultConsultationFee;
  }
  if (input.bio !== undefined) updatePayload.bio = input.bio || null;
  if (input.status !== undefined) updatePayload.status = input.status;

  const { data: updated, error } = await supabase
    .from("doctors")
    .update(updatePayload)
    .eq("id", doctorId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to update doctor: ${error?.message}`);
  }

  if (input.branches) {
    const nextBranchIds = input.branches.map((b) => b.branchId);
    const removableBranchIds = (existing.doctor_branches ?? [])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((db: any) => db.branch_id as string)
      .filter(
        (bId: string) => !nextBranchIds.includes(bId) && canAccessBranch(ctx, bId)
      );

    if (removableBranchIds.length > 0) {
      await supabase
        .from("doctor_branches")
        .delete()
        .eq("doctor_id", doctorId)
        .in("branch_id", removableBranchIds);
    }

    for (const b of input.branches) {
      await supabase.from("doctor_branches").upsert(
        {
          id: crypto.randomUUID(),
          doctor_id: doctorId,
          branch_id: b.branchId,
          consultation_fee: b.consultationFee,
          slot_duration_minutes: b.slotDurationMinutes,
          is_primary: b.isPrimary,
          is_active: b.isActive,
          updated_at: nowIso,
        },
        { onConflict: "doctor_id,branch_id" }
      );
    }
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId:
      ctx.activeBranchId ?? existing.doctor_branches?.[0]?.branch_id ?? null,
    actorUserId: ctx.userId,
    action: "DOCTOR_UPDATED",
    entityType: "Doctor",
    entityId: doctorId,
    summary: `Updated profile for Dr. ${updated.first_name} ${updated.last_name} (${updated.doctor_code})`,
    previousValues: {
      specialization: existing.specialization,
      status: existing.status,
      defaultConsultationFee: existing.default_consultation_fee,
    },
    newValues: {
      specialization: updated.specialization,
      status: updated.status,
      defaultConsultationFee: updated.default_consultation_fee,
      branchesUpdated: Boolean(input.branches),
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapDoctorRow(updated);
}

export async function saveDoctorBranchSchedules(
  ctx: AuthContext,
  doctorId: string,
  input: UpsertSchedulesInput,
  meta: RequestMeta
) {
  await assertBranchAccess(ctx, input.branchId);
  const supabase = createSupabaseAdminClient();

  const { data: assignment } = await supabase
    .from("doctor_branches")
    .select(
      `
      *,
      doctor:doctors ( id, organization_id, first_name, last_name ),
      branch:branches ( id, code, name )
    `
    )
    .eq("doctor_id", doctorId)
    .eq("branch_id", input.branchId)
    .maybeSingle();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const doc = assignment?.doctor as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const branch = assignment?.branch as any;

  if (!assignment || !doc || doc.organization_id !== ctx.organizationId) {
    throw new NotFoundError("Doctor is not assigned to the selected branch.");
  }

  for (const day of input.days) {
    if (!day.isWorking) continue;
    const start = toMinutes(day.startTime);
    const end = toMinutes(day.endTime);
    if (start >= end) {
      throw new ValidationError(
        `Working end time must be after start time for day ${day.dayOfWeek}.`
      );
    }
    if (day.breakStartTime && day.breakEndTime) {
      const bStart = toMinutes(day.breakStartTime);
      const bEnd = toMinutes(day.breakEndTime);
      if (bStart >= bEnd || bStart < start || bEnd > end) {
        throw new ValidationError(
          `Break window must fall strictly inside working hours for day ${day.dayOfWeek}.`
        );
      }
    }
  }

  const nowIso = new Date().toISOString();
  await supabase.from("doctor_schedules").upsert(
    input.days.map((day) => ({
      id: crypto.randomUUID(),
      doctor_id: doctorId,
      branch_id: input.branchId,
      day_of_week: day.dayOfWeek,
      is_working: day.isWorking,
      start_time: day.startTime,
      end_time: day.endTime,
      break_start_time: day.breakStartTime || null,
      break_end_time: day.breakEndTime || null,
      slot_duration_minutes: day.slotDurationMinutes,
      updated_at: nowIso,
    })),
    { onConflict: "doctor_id,branch_id,day_of_week" }
  );

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: "DOCTOR_SCHEDULE_UPDATED",
    entityType: "DoctorSchedule",
    entityId: doctorId,
    summary: `Updated weekly schedule for Dr. ${doc.first_name} ${doc.last_name} at ${branch.name}`,
    newValues: {
      branchCode: branch.code,
      workingDays: input.days.filter((d) => d.isWorking).map((d) => d.dayOfWeek),
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  const { data: saved } = await supabase
    .from("doctor_schedules")
    .select("*")
    .eq("doctor_id", doctorId)
    .eq("branch_id", input.branchId)
    .order("day_of_week", { ascending: true });

  return (saved ?? []).map((s) => ({
    id: s.id,
    doctorId: s.doctor_id,
    branchId: s.branch_id,
    dayOfWeek: s.day_of_week,
    isWorking: s.is_working,
    startTime: s.start_time,
    endTime: s.end_time,
    breakStartTime: s.break_start_time,
    breakEndTime: s.break_end_time,
    slotDurationMinutes: s.slot_duration_minutes,
  }));
}

export async function createDoctorLeave(
  ctx: AuthContext,
  doctorId: string,
  input: CreateDoctorLeaveInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: doctor } = await supabase
    .from("doctors")
    .select("*, doctor_branches ( branch_id, is_active )")
    .eq("id", doctorId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!doctor) {
    throw new NotFoundError("Doctor profile not found.");
  }

  if (input.branchId) {
    await assertBranchAccess(ctx, input.branchId);
  } else if (!ctx.allBranchesAccess && !ctx.isSuperAdmin) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const activeDbs = (doctor.doctor_branches ?? []).filter((db: any) => db.is_active);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const allOwned = activeDbs.every((db: any) =>
      canAccessBranch(ctx, db.branch_id)
    );
    if (!allOwned) {
      throw new ForbiddenError(
        "Select your specific authorized branch when scheduling leave for a multi-branch doctor."
      );
    }
  }

  const startDate = new Date(input.startDate);
  startDate.setHours(0, 0, 0, 0);
  const endDate = new Date(input.endDate);
  endDate.setHours(23, 59, 59, 999);

  const { data: leave, error } = await supabase
    .from("doctor_leaves")
    .insert({
      id: crypto.randomUUID(),
      organization_id: ctx.organizationId,
      doctor_id: doctorId,
      branch_id: input.branchId || null,
      start_date: startDate.toISOString(),
      end_date: endDate.toISOString(),
      leave_type: input.leaveType,
      status: "APPROVED",
      reason: input.reason || null,
    })
    .select(
      `
      *,
      branch:branches ( id, code, name )
    `
    )
    .single();

  if (error || !leave) {
    throw new Error(`Failed to create doctor leave: ${error?.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId ?? ctx.activeBranchId,
    actorUserId: ctx.userId,
    action: "DOCTOR_LEAVE_CREATED",
    entityType: "DoctorLeave",
    entityId: leave.id,
    summary: `Scheduled ${input.leaveType} leave for Dr. ${doctor.first_name} ${doctor.last_name} (${input.startDate} to ${input.endDate})`,
    newValues: {
      doctorId,
      branchId: input.branchId ?? null,
      startDate: input.startDate,
      endDate: input.endDate,
      leaveType: input.leaveType,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return {
    id: leave.id,
    branchId: leave.branch_id,
    startDate: new Date(leave.start_date),
    endDate: new Date(leave.end_date),
    leaveType: leave.leave_type as LeaveType,
    status: leave.status as LeaveStatus,
    reason: leave.reason,
    branch: leave.branch,
  };
}

export async function cancelDoctorLeave(
  ctx: AuthContext,
  doctorId: string,
  leaveId: string,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: leave } = await supabase
    .from("doctor_leaves")
    .select("*, doctor:doctors ( first_name, last_name )")
    .eq("id", leaveId)
    .eq("doctor_id", doctorId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!leave) {
    throw new NotFoundError("Leave record not found.");
  }
  if (leave.branch_id) {
    await assertBranchAccess(ctx, leave.branch_id);
  }

  const { data: updated } = await supabase
    .from("doctor_leaves")
    .update({ status: "CANCELLED", updated_at: new Date().toISOString() })
    .eq("id", leaveId)
    .select()
    .single();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const doc = leave.doctor as any;
  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: leave.branch_id ?? ctx.activeBranchId,
    actorUserId: ctx.userId,
    action: "DOCTOR_LEAVE_CANCELLED",
    entityType: "DoctorLeave",
    entityId: leaveId,
    summary: `Cancelled leave for Dr. ${doc?.first_name ?? ""} ${doc?.last_name ?? ""}`.trim(),
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return updated;
}

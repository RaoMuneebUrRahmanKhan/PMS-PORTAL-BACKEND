import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  assertBranchAccess,
  resolveScopedBranchIds,
  type AuthContext,
} from "@/lib/permissions";
import {
  nextSequenceCode,
  recordAuditLog,
  type RequestMeta,
} from "@/lib/audit";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { z } from "zod";
import {
  consultationSchema,
  odontogramEntrySchema,
  prescriptionSchema,
  treatmentPlanSchema,
} from "./schemas";

export type ConsultationInput = z.infer<typeof consultationSchema>;
export type OdontogramEntryInput = z.infer<typeof odontogramEntrySchema>;
export type TreatmentPlanInput = z.infer<typeof treatmentPlanSchema>;
export type PrescriptionInput = z.infer<typeof prescriptionSchema>;

export async function listConsultations(
  ctx: AuthContext,
  filters?: { patientId?: string; branchId?: string; limit?: number }
) {
  const supabase = createSupabaseAdminClient();
  const scopedBranchIds = resolveScopedBranchIds(ctx, filters?.branchId);

  let q = supabase
    .from("consultations")
    .select(
      `
      *,
      patient:patients ( id, patient_code, first_name, last_name ),
      doctor:doctors ( id, doctor_code, first_name, last_name, specialization ),
      branch:branches ( id, code, name )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .limit(filters?.limit ?? 50);

  if (scopedBranchIds !== null) {
    if (scopedBranchIds.length === 0) return [];
    q = q.in("branch_id", scopedBranchIds);
  }
  if (filters?.patientId) {
    q = q.eq("patient_id", filters.patientId);
  }

  const { data, error } = await q;
  if (error) {
    throw new Error(`Failed to list consultations: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((c: any) => ({
    id: c.id as string,
    branchId: c.branch_id as string,
    patientId: c.patient_id as string,
    doctorId: c.doctor_id as string,
    appointmentId: (c.appointment_id as string | null) ?? null,
    chiefComplaint: c.chief_complaint as string,
    clinicalFindings: (c.clinical_findings as string | null) ?? null,
    diagnosis: (c.diagnosis as string | null) ?? null,
    vitals: c.vitals ?? null,
    followUpNotes: (c.follow_up_notes as string | null) ?? null,
    nextVisitDate: c.next_visit_date ? new Date(c.next_visit_date) : null,
    createdAt: new Date(c.created_at),
    patient: c.patient
      ? {
          id: c.patient.id,
          patientCode: c.patient.patient_code,
          firstName: c.patient.first_name,
          lastName: c.patient.last_name,
        }
      : null,
    doctor: c.doctor
      ? {
          id: c.doctor.id,
          doctorCode: c.doctor.doctor_code,
          firstName: c.doctor.first_name,
          lastName: c.doctor.last_name,
          specialization: c.doctor.specialization,
        }
      : null,
    branch: c.branch
      ? { id: c.branch.id, code: c.branch.code, name: c.branch.name }
      : null,
  }));
}

export async function createConsultation(
  ctx: AuthContext,
  input: ConsultationInput,
  meta: RequestMeta
) {
  assertBranchAccess(ctx, input.branchId);
  const supabase = createSupabaseAdminClient();

  const [{ data: patient }, { data: doctor }] = await Promise.all([
    supabase
      .from("patients")
      .select("id, first_name, last_name, patient_code")
      .eq("id", input.patientId)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle(),
    supabase
      .from("doctors")
      .select("id, first_name, last_name")
      .eq("id", input.doctorId)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle(),
  ]);

  if (!patient) throw new NotFoundError("Patient not found.");
  if (!doctor) throw new NotFoundError("Doctor not found.");

  const id = crypto.randomUUID();
  const { error } = await supabase.from("consultations").insert({
    id,
    organization_id: ctx.organizationId,
    branch_id: input.branchId,
    patient_id: input.patientId,
    doctor_id: input.doctorId,
    appointment_id: input.appointmentId || null,
    chief_complaint: input.chiefComplaint,
    clinical_findings: input.clinicalFindings || null,
    diagnosis: input.diagnosis || null,
    vitals: input.vitals ?? null,
    follow_up_notes: input.followUpNotes || null,
    next_visit_date: input.nextVisitDate || null,
    created_by_id: ctx.userId,
  });

  if (error) {
    throw new Error(`Failed to record consultation: ${error.message}`);
  }

  await supabase.from("patient_branch_access").upsert(
    {
      id: crypto.randomUUID(),
      patient_id: input.patientId,
      branch_id: input.branchId,
      last_visit_at: new Date().toISOString(),
    },
    { onConflict: "patient_id,branch_id" }
  );

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: "CONSULTATION_CREATED",
    entityType: "Consultation",
    entityId: id,
    summary: `Recorded clinical consultation for ${patient.first_name} ${patient.last_name} (${patient.patient_code})`,
    newValues: {
      chiefComplaint: input.chiefComplaint,
      diagnosis: input.diagnosis || null,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id };
}

export async function listOdontogramEntries(
  ctx: AuthContext,
  patientId: string
) {
  const supabase = createSupabaseAdminClient();

  const { data: patient } = await supabase
    .from("patients")
    .select("id")
    .eq("id", patientId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!patient) throw new NotFoundError("Patient not found.");

  const { data, error } = await supabase
    .from("odontogram_entries")
    .select(
      `
      *,
      doctor:doctors ( id, first_name, last_name ),
      branch:branches ( id, code, name )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .eq("patient_id", patientId)
    .order("recorded_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to load odontogram: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((e: any) => ({
    id: e.id as string,
    toothNumber: e.tooth_number as string,
    surface: (e.surface as string | null) ?? null,
    condition: e.condition as string,
    notes: (e.notes as string | null) ?? null,
    recordedAt: new Date(e.recorded_at),
    updatedAt: new Date(e.updated_at),
    doctorName: e.doctor
      ? `Dr. ${e.doctor.first_name} ${e.doctor.last_name}`
      : null,
    branchCode: e.branch?.code ?? null,
  }));
}

export async function recordOdontogramEntry(
  ctx: AuthContext,
  input: OdontogramEntryInput,
  meta: RequestMeta
) {
  assertBranchAccess(ctx, input.branchId);
  const supabase = createSupabaseAdminClient();

  const { data: patient } = await supabase
    .from("patients")
    .select("id, patient_code, first_name, last_name")
    .eq("id", input.patientId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!patient) throw new NotFoundError("Patient not found.");

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  const { error } = await supabase.from("odontogram_entries").insert({
    id,
    organization_id: ctx.organizationId,
    branch_id: input.branchId,
    patient_id: input.patientId,
    doctor_id: input.doctorId || null,
    tooth_number: input.toothNumber,
    surface: input.surface || null,
    condition: input.condition,
    notes: input.notes || null,
    recorded_at: nowIso,
    updated_at: nowIso,
  });

  if (error) {
    throw new Error(`Failed to save odontogram entry: ${error.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: "ODONTOGRAM_RECORDED",
    entityType: "OdontogramEntry",
    entityId: id,
    summary: `Charted Tooth #${input.toothNumber} (${input.condition}) for ${patient.patient_code}`,
    newValues: {
      toothNumber: input.toothNumber,
      surface: input.surface || null,
      condition: input.condition,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id, updatedAt: nowIso };
}

export async function listTreatmentPlans(
  ctx: AuthContext,
  filters?: { patientId?: string; branchId?: string }
) {
  const supabase = createSupabaseAdminClient();
  const scopedBranchIds = resolveScopedBranchIds(ctx, filters?.branchId);

  let q = supabase
    .from("treatment_plans")
    .select(
      `
      *,
      patient:patients ( id, patient_code, first_name, last_name ),
      doctor:doctors ( id, first_name, last_name ),
      branch:branches ( id, code, name ),
      items:treatment_plan_items ( * )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (scopedBranchIds !== null) {
    if (scopedBranchIds.length === 0) return [];
    q = q.in("branch_id", scopedBranchIds);
  }
  if (filters?.patientId) {
    q = q.eq("patient_id", filters.patientId);
  }

  const { data, error } = await q;
  if (error) {
    throw new Error(`Failed to list treatment plans: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((p: any) => ({
    id: p.id as string,
    branchId: p.branch_id as string,
    patientId: p.patient_id as string,
    doctorId: p.doctor_id as string,
    title: p.title as string,
    status: p.status as string,
    estimatedTotal: p.estimated_total as number,
    notes: (p.notes as string | null) ?? null,
    createdAt: new Date(p.created_at),
    patient: p.patient
      ? {
          id: p.patient.id,
          patientCode: p.patient.patient_code,
          firstName: p.patient.first_name,
          lastName: p.patient.last_name,
        }
      : null,
    doctor: p.doctor
      ? {
          id: p.doctor.id,
          firstName: p.doctor.first_name,
          lastName: p.doctor.last_name,
        }
      : null,
    branch: p.branch
      ? { id: p.branch.id, code: p.branch.code, name: p.branch.name }
      : null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: (p.items ?? []).map((it: any) => ({
      id: it.id as string,
      procedureName: it.procedure_name as string,
      toothNumber: (it.tooth_number as string | null) ?? null,
      surface: (it.surface as string | null) ?? null,
      estimatedFee: it.estimated_fee as number,
      discount: it.discount as number,
      status: it.status as string,
      completedAt: it.completed_at ? new Date(it.completed_at) : null,
      notes: (it.notes as string | null) ?? null,
    })),
  }));
}

export async function createTreatmentPlan(
  ctx: AuthContext,
  input: TreatmentPlanInput,
  meta: RequestMeta
) {
  assertBranchAccess(ctx, input.branchId);
  const supabase = createSupabaseAdminClient();

  const estimatedTotal = input.items.reduce(
    (sum, item) => sum + Math.max(0, item.estimatedFee - (item.discount ?? 0)),
    0
  );

  const planId = crypto.randomUUID();
  const { error: planErr } = await supabase.from("treatment_plans").insert({
    id: planId,
    organization_id: ctx.organizationId,
    branch_id: input.branchId,
    patient_id: input.patientId,
    doctor_id: input.doctorId,
    title: input.title,
    status: "PROPOSED",
    estimated_total: estimatedTotal,
    notes: input.notes || null,
    created_by_id: ctx.userId,
  });

  if (planErr) {
    throw new Error(`Failed to create treatment plan: ${planErr.message}`);
  }

  const itemRows = input.items.map((item) => ({
    id: crypto.randomUUID(),
    treatment_plan_id: planId,
    procedure_name: item.procedureName,
    tooth_number: item.toothNumber || null,
    surface: item.surface || null,
    estimated_fee: item.estimatedFee,
    discount: item.discount ?? 0,
    status: "PLANNED",
    notes: item.notes || null,
  }));

  const { error: itemsErr } = await supabase
    .from("treatment_plan_items")
    .insert(itemRows);

  if (itemsErr) {
    throw new Error(`Failed to add treatment procedures: ${itemsErr.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: "TREATMENT_PLAN_CREATED",
    entityType: "TreatmentPlan",
    entityId: planId,
    summary: `Created treatment plan "${input.title}" (PKR ${estimatedTotal})`,
    newValues: { title: input.title, estimatedTotal, itemCount: itemRows.length },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id: planId, estimatedTotal };
}

export async function updateTreatmentItemStatus(
  ctx: AuthContext,
  itemId: string,
  status: "PLANNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED",
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: item } = await supabase
    .from("treatment_plan_items")
    .select(
      `
      id,
      procedure_name,
      status,
      treatment_plan_id,
      plan:treatment_plans ( id, organization_id, branch_id, title )
    `
    )
    .eq("id", itemId)
    .maybeSingle();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const plan = (item as any)?.plan;
  if (!item || !plan || plan.organization_id !== ctx.organizationId) {
    throw new NotFoundError("Treatment plan item not found.");
  }

  assertBranchAccess(ctx, plan.branch_id);

  const { error } = await supabase
    .from("treatment_plan_items")
    .update({
      status,
      completed_at: status === "COMPLETED" ? new Date().toISOString() : null,
    })
    .eq("id", itemId);

  if (error) {
    throw new Error(`Failed to update procedure status: ${error.message}`);
  }

  const { data: siblingItems } = await supabase
    .from("treatment_plan_items")
    .select("status")
    .eq("treatment_plan_id", plan.id);

  const statuses = (siblingItems ?? []).map((s) => s.status);
  let nextPlanStatus = "PROPOSED";
  if (statuses.length > 0 && statuses.every((s) => s === "COMPLETED" || s === "CANCELLED")) {
    nextPlanStatus = statuses.every((s) => s === "CANCELLED") ? "CANCELLED" : "COMPLETED";
  } else if (statuses.some((s) => s === "IN_PROGRESS" || s === "COMPLETED")) {
    nextPlanStatus = "IN_PROGRESS";
  }

  await supabase
    .from("treatment_plans")
    .update({ status: nextPlanStatus, updated_at: new Date().toISOString() })
    .eq("id", plan.id);

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: plan.branch_id,
    actorUserId: ctx.userId,
    action: "TREATMENT_ITEM_UPDATED",
    entityType: "TreatmentPlanItem",
    entityId: itemId,
    summary: `Updated "${item.procedure_name}" to ${status}`,
    previousValues: { status: item.status },
    newValues: { status, planStatus: nextPlanStatus },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id: itemId, status, planStatus: nextPlanStatus };
}

export async function listPrescriptions(
  ctx: AuthContext,
  filters?: { patientId?: string; branchId?: string }
) {
  const supabase = createSupabaseAdminClient();
  const scopedBranchIds = resolveScopedBranchIds(ctx, filters?.branchId);

  let q = supabase
    .from("prescriptions")
    .select(
      `
      *,
      patient:patients ( id, patient_code, first_name, last_name ),
      doctor:doctors ( id, first_name, last_name, qualifications ),
      branch:branches ( id, code, name ),
      items:prescription_items ( * )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("issued_at", { ascending: false })
    .limit(50);

  if (scopedBranchIds !== null) {
    if (scopedBranchIds.length === 0) return [];
    q = q.in("branch_id", scopedBranchIds);
  }
  if (filters?.patientId) {
    q = q.eq("patient_id", filters.patientId);
  }

  const { data, error } = await q;
  if (error) {
    throw new Error(`Failed to list prescriptions: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((rx: any) => ({
    id: rx.id as string,
    prescriptionCode: rx.prescription_code as string,
    branchId: rx.branch_id as string,
    patientId: rx.patient_id as string,
    doctorId: rx.doctor_id as string,
    diagnosis: (rx.diagnosis as string | null) ?? null,
    notes: (rx.notes as string | null) ?? null,
    issuedAt: new Date(rx.issued_at),
    patient: rx.patient
      ? {
          id: rx.patient.id,
          patientCode: rx.patient.patient_code,
          firstName: rx.patient.first_name,
          lastName: rx.patient.last_name,
        }
      : null,
    doctor: rx.doctor
      ? {
          id: rx.doctor.id,
          firstName: rx.doctor.first_name,
          lastName: rx.doctor.last_name,
          qualifications: rx.doctor.qualifications,
        }
      : null,
    branch: rx.branch
      ? { id: rx.branch.id, code: rx.branch.code, name: rx.branch.name }
      : null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: (rx.items ?? []).map((it: any) => ({
      id: it.id as string,
      medicationName: it.medication_name as string,
      dosage: it.dosage as string,
      frequency: it.frequency as string,
      duration: it.duration as string,
      route: (it.route as string | null) ?? "Oral",
      instructions: (it.instructions as string | null) ?? null,
    })),
  }));
}

export async function createPrescription(
  ctx: AuthContext,
  input: PrescriptionInput,
  meta: RequestMeta
) {
  assertBranchAccess(ctx, input.branchId);
  if (input.items.length === 0) {
    throw new ValidationError("Add at least one medication.");
  }

  const supabase = createSupabaseAdminClient();
  const prescriptionCode = await nextSequenceCode(
    ctx.organizationId,
    "PRESCRIPTION",
    "RX",
    6
  );
  const rxId = crypto.randomUUID();

  const { error: rxErr } = await supabase.from("prescriptions").insert({
    id: rxId,
    organization_id: ctx.organizationId,
    branch_id: input.branchId,
    prescription_code: prescriptionCode,
    patient_id: input.patientId,
    doctor_id: input.doctorId,
    consultation_id: input.consultationId || null,
    diagnosis: input.diagnosis || null,
    notes: input.notes || null,
  });

  if (rxErr) {
    throw new Error(`Failed to create prescription: ${rxErr.message}`);
  }

  const { error: itemsErr } = await supabase.from("prescription_items").insert(
    input.items.map((it) => ({
      id: crypto.randomUUID(),
      prescription_id: rxId,
      medication_name: it.medicationName,
      dosage: it.dosage,
      frequency: it.frequency,
      duration: it.duration,
      route: it.route || "Oral",
      instructions: it.instructions || null,
    }))
  );

  if (itemsErr) {
    throw new Error(`Failed to save prescription items: ${itemsErr.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: "PRESCRIPTION_ISSUED",
    entityType: "Prescription",
    entityId: rxId,
    summary: `Issued digital prescription ${prescriptionCode} (${input.items.length} medication(s))`,
    newValues: { prescriptionCode, itemCount: input.items.length },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id: rxId, prescriptionCode };
}

export interface VisitTimelineEvent {
  id: string;
  kind: "APPOINTMENT" | "CONSULTATION" | "TREATMENT_PLAN" | "PRESCRIPTION" | "DOCUMENT";
  title: string;
  subtitle: string;
  status?: string;
  branchCode?: string | null;
  occurredAt: Date;
}

export async function getPatientVisitHistory(
  ctx: AuthContext,
  patientId: string
): Promise<VisitTimelineEvent[]> {
  const supabase = createSupabaseAdminClient();

  const [
    { data: appointments },
    { data: consultations },
    { data: plans },
    { data: prescriptions },
    { data: documents },
  ] = await Promise.all([
    supabase
      .from("appointments")
      .select("id, appointment_code, type, status, scheduled_start, branch:branches(code), doctor:doctors(first_name, last_name)")
      .eq("organization_id", ctx.organizationId)
      .eq("patient_id", patientId)
      .order("scheduled_start", { ascending: false })
      .limit(30),
    supabase
      .from("consultations")
      .select("id, chief_complaint, diagnosis, created_at, branch:branches(code), doctor:doctors(first_name, last_name)")
      .eq("organization_id", ctx.organizationId)
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("treatment_plans")
      .select("id, title, status, estimated_total, created_at, branch:branches(code)")
      .eq("organization_id", ctx.organizationId)
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("prescriptions")
      .select("id, prescription_code, diagnosis, issued_at, branch:branches(code), doctor:doctors(first_name, last_name)")
      .eq("organization_id", ctx.organizationId)
      .eq("patient_id", patientId)
      .order("issued_at", { ascending: false })
      .limit(20),
    supabase
      .from("patient_documents")
      .select("id, title, category, created_at, branch:branches(code)")
      .eq("organization_id", ctx.organizationId)
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const events: VisitTimelineEvent[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const a of (appointments ?? []) as any[]) {
    events.push({
      id: `apt-${a.id}`,
      kind: "APPOINTMENT",
      title: `Appointment ${a.appointment_code}`,
      subtitle: a.doctor ? `Dr. ${a.doctor.first_name} ${a.doctor.last_name}` : a.type,
      status: a.status,
      branchCode: a.branch?.code ?? null,
      occurredAt: new Date(a.scheduled_start),
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const c of (consultations ?? []) as any[]) {
    events.push({
      id: `con-${c.id}`,
      kind: "CONSULTATION",
      title: `Consultation: ${c.chief_complaint}`,
      subtitle: c.diagnosis || (c.doctor ? `Dr. ${c.doctor.first_name} ${c.doctor.last_name}` : "Clinical Note"),
      branchCode: c.branch?.code ?? null,
      occurredAt: new Date(c.created_at),
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const p of (plans ?? []) as any[]) {
    events.push({
      id: `plan-${p.id}`,
      kind: "TREATMENT_PLAN",
      title: `Treatment Plan: ${p.title}`,
      subtitle: `Estimate PKR ${Number(p.estimated_total).toLocaleString()}`,
      status: p.status,
      branchCode: p.branch?.code ?? null,
      occurredAt: new Date(p.created_at),
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const rx of (prescriptions ?? []) as any[]) {
    events.push({
      id: `rx-${rx.id}`,
      kind: "PRESCRIPTION",
      title: `Prescription ${rx.prescription_code}`,
      subtitle: rx.diagnosis || (rx.doctor ? `Dr. ${rx.doctor.first_name} ${rx.doctor.last_name}` : "Digital Rx"),
      branchCode: rx.branch?.code ?? null,
      occurredAt: new Date(rx.issued_at),
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const d of (documents ?? []) as any[]) {
    events.push({
      id: `doc-${d.id}`,
      kind: "DOCUMENT",
      title: `Document: ${d.title}`,
      subtitle: d.category,
      branchCode: d.branch?.code ?? null,
      occurredAt: new Date(d.created_at),
    });
  }

  return events.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
}

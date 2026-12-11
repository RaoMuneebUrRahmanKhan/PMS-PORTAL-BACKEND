import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { nextSequenceCode, recordAuditLog, type RequestMeta } from "@/lib/audit";
import {
  assertBranchAccess,
  canAccessBranch,
  type AuthContext,
} from "@/lib/permissions-core";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  deletePrivateFile,
  getPatientDocumentSignedUrl,
  savePrivatePatientDocument,
} from "@/lib/storage";
import type { DocumentCategory, Gender, PatientStatus } from "@/types/enums";
import {
  DEFAULT_DUPLICATE_RULES,
  evaluateDuplicateCandidate,
  normalizePhoneNumber,
  type DuplicateDetectionRules,
  type DuplicateMatchResult,
  type PatientIdentityProbe,
} from "./duplicate-detection";
import type { CreatePatientInput, UpdatePatientInput } from "./schemas";

export interface PatientListFilters {
  search?: string;
  status?: "ALL" | PatientStatus;
  gender?: "ALL" | Gender;
  branchId?: string;
  scope?: "ORGANIZATION" | "ACTIVE_BRANCH";
  registeredFrom?: string;
  registeredTo?: string;
  page?: number;
  pageSize?: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapPatientRow(p: any) {
  return {
    id: p.id,
    organizationId: p.organization_id,
    patientCode: p.patient_code,
    registeredBranchId: p.registered_branch_id,
    firstName: p.first_name,
    lastName: p.last_name,
    dateOfBirth: new Date(p.date_of_birth),
    gender: p.gender as Gender,
    phone: p.phone,
    normalizedPhone: p.normalized_phone,
    email: p.email,
    address: p.address,
    city: p.city,
    bloodGroup: p.blood_group,
    status: p.status as PatientStatus,
    medicalHistory: p.medical_history,
    dentalHistory: p.dental_history,
    notes: p.notes,
    registeredAt: new Date(p.registered_at),
    createdById: p.created_by_id,
    createdAt: new Date(p.created_at),
    updatedAt: new Date(p.updated_at),
  };
}

export async function findDuplicatePatients(
  organizationId: string,
  probe: PatientIdentityProbe,
  options?: {
    excludePatientId?: string;
    rules?: Partial<DuplicateDetectionRules>;
  }
): Promise<DuplicateMatchResult[]> {
  const rules: DuplicateDetectionRules = {
    ...DEFAULT_DUPLICATE_RULES,
    ...(options?.rules ?? {}),
  };

  const normalizedPhone = normalizePhoneNumber(probe.phone ?? "");
  const last7 = normalizedPhone.length >= 7 ? normalizedPhone.slice(-7) : "";
  const firstName = (probe.firstName ?? "").trim();
  const lastName = (probe.lastName ?? "").trim();
  const email = (probe.email ?? "").trim().toLowerCase();

  const orParts: string[] = [];
  if (normalizedPhone.length >= 7) {
    orParts.push(`normalized_phone.eq.${normalizedPhone}`);
  }
  if (last7) {
    orParts.push(`normalized_phone.ilike.%${last7}`);
  }
  if (firstName && lastName) {
    orParts.push(
      `and(first_name.ilike.${firstName},last_name.ilike.${lastName})`
    );
  }
  if (email) {
    orParts.push(`email.ilike.${email}`);
  }

  if (orParts.length === 0) return [];

  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("patients")
    .select(
      `
      id,
      patient_code,
      first_name,
      last_name,
      date_of_birth,
      phone,
      normalized_phone,
      email,
      status,
      registered_branch:branches!patients_registered_branch_id_fkey ( id, code, name )
    `
    )
    .eq("organization_id", organizationId)
    .or(orParts.join(","))
    .limit(25);

  if (options?.excludePatientId) {
    query = query.neq("id", options.excludePatientId);
  }

  const { data: candidates } = await query;

  const matches: DuplicateMatchResult[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const cand of (candidates ?? []) as any[]) {
    const result = evaluateDuplicateCandidate(
      probe,
      {
        id: cand.id,
        patientCode: cand.patient_code,
        firstName: cand.first_name,
        lastName: cand.last_name,
        dateOfBirth: new Date(cand.date_of_birth),
        phone: cand.phone,
        normalizedPhone: cand.normalized_phone,
        email: cand.email,
        status: cand.status,
        registeredBranch: cand.registered_branch,
      },
      rules
    );
    if (result) matches.push(result);
  }

  return matches.sort((a, b) => b.score - a.score);
}

export async function listPatients(
  ctx: AuthContext,
  filters: PatientListFilters = {}
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, filters.pageSize ?? 15));
  const supabase = createSupabaseAdminClient();

  let branchPatientIds: string[] | null = null;
  let targetBranchFilter: string | null = null;

  if (filters.branchId && filters.branchId !== "ALL") {
    await assertBranchAccess(ctx, filters.branchId);
    targetBranchFilter = filters.branchId;
  } else if (filters.scope === "ACTIVE_BRANCH" && ctx.activeBranchId) {
    targetBranchFilter = ctx.activeBranchId;
  }

  if (targetBranchFilter) {
    const { data: accessRows } = await supabase
      .from("patient_branch_access")
      .select("patient_id")
      .eq("branch_id", targetBranchFilter);
    branchPatientIds = (accessRows ?? []).map((r) => r.patient_id);
  }

  let query = supabase
    .from("patients")
    .select(
      `
      *,
      registered_branch:branches!patients_registered_branch_id_fkey ( id, code, name, city ),
      patient_branch_access (
        is_home_branch,
        last_visit_at,
        branch:branches ( id, code, name )
      )
    `,
      { count: "exact" }
    )
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (targetBranchFilter) {
    if (branchPatientIds && branchPatientIds.length > 0) {
      query = query.or(
        `registered_branch_id.eq.${targetBranchFilter},id.in.(${branchPatientIds.join(",")})`
      );
    } else {
      query = query.eq("registered_branch_id", targetBranchFilter);
    }
  }

  if (filters.status && filters.status !== "ALL") {
    query = query.eq("status", filters.status);
  }
  if (filters.gender && filters.gender !== "ALL") {
    query = query.eq("gender", filters.gender);
  }
  if (filters.registeredFrom) {
    query = query.gte(
      "registered_at",
      new Date(filters.registeredFrom).toISOString()
    );
  }
  if (filters.registeredTo) {
    const end = new Date(filters.registeredTo);
    end.setHours(23, 59, 59, 999);
    query = query.lte("registered_at", end.toISOString());
  }
  if (filters.search?.trim()) {
    const q = filters.search.trim();
    const digits = normalizePhoneNumber(q);
    const searchParts = [
      `patient_code.ilike.%${q}%`,
      `first_name.ilike.%${q}%`,
      `last_name.ilike.%${q}%`,
      `phone.ilike.%${q}%`,
      `email.ilike.%${q}%`,
    ];
    if (digits.length >= 4) {
      searchParts.push(`normalized_phone.ilike.%${digits}%`);
    }
    query = query.or(searchParts.join(","));
  }

  const { data: rows, count, error } = await query;
  if (error) {
    throw new Error(`Failed to list patients: ${error.message}`);
  }

  const patientIds = (rows ?? []).map((p) => p.id);
  const [{ data: aptCounts }, { data: docCounts }] = await Promise.all([
    patientIds.length > 0
      ? supabase
          .from("appointments")
          .select("patient_id")
          .in("patient_id", patientIds)
      : Promise.resolve({ data: [] }),
    patientIds.length > 0
      ? supabase
          .from("patient_documents")
          .select("patient_id")
          .in("patient_id", patientIds)
      : Promise.resolve({ data: [] }),
  ]);

  const aptCountMap = new Map<string, number>();
  for (const r of aptCounts ?? []) {
    aptCountMap.set(r.patient_id, (aptCountMap.get(r.patient_id) ?? 0) + 1);
  }
  const docCountMap = new Map<string, number>();
  for (const r of docCounts ?? []) {
    docCountMap.set(r.patient_id, (docCountMap.get(r.patient_id) ?? 0) + 1);
  }

  const total = count ?? 0;

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: (rows ?? []).map((p: any) => ({
      id: p.id,
      patientCode: p.patient_code,
      firstName: p.first_name,
      lastName: p.last_name,
      fullName: `${p.first_name} ${p.last_name}`,
      dateOfBirth: new Date(p.date_of_birth),
      gender: p.gender as Gender,
      phone: p.phone,
      email: p.email,
      city: p.city,
      status: p.status as PatientStatus,
      registeredAt: new Date(p.registered_at),
      registeredBranch: p.registered_branch,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      visitedBranches: (p.patient_branch_access ?? []).map((ba: any) => ({
        id: ba.branch.id,
        code: ba.branch.code,
        name: ba.branch.name,
        isHomeBranch: ba.is_home_branch,
        lastVisitAt: new Date(ba.last_visit_at),
      })),
      appointmentsCount: aptCountMap.get(p.id) ?? 0,
      documentsCount: docCountMap.get(p.id) ?? 0,
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getPatientById(ctx: AuthContext, patientId: string) {
  const supabase = createSupabaseAdminClient();
  const { data: patient } = await supabase
    .from("patients")
    .select(
      `
      *,
      registered_branch:branches!patients_registered_branch_id_fkey ( id, code, name, city ),
      patient_contacts ( * ),
      patient_branch_access (
        *,
        branch:branches ( id, code, name, city )
      ),
      patient_documents (
        *,
        branch:branches ( id, code, name ),
        uploaded_by:users ( id, first_name, last_name, employee_code )
      ),
      appointments (
        *,
        branch:branches ( id, code, name ),
        doctor:doctors ( id, doctor_code, first_name, last_name, specialization )
      )
    `
    )
    .eq("id", patientId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!patient) {
    throw new NotFoundError("Patient record not found.");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const contacts = ((patient.patient_contacts ?? []) as any[])
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((c) => ({
      id: c.id,
      patientId: c.patient_id,
      name: c.name,
      relationship: c.relationship,
      phone: c.phone,
      email: c.email,
      isEmergency: c.is_emergency,
      isPrimary: c.is_primary,
      notes: c.notes,
      createdAt: new Date(c.created_at),
      updatedAt: new Date(c.updated_at),
    }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const branchAccess = ((patient.patient_branch_access ?? []) as any[])
    .sort(
      (a, b) =>
        new Date(b.last_visit_at).getTime() - new Date(a.last_visit_at).getTime()
    )
    .map((ba) => ({
      id: ba.id,
      patientId: ba.patient_id,
      branchId: ba.branch_id,
      isHomeBranch: ba.is_home_branch,
      firstVisitAt: new Date(ba.first_visit_at),
      lastVisitAt: new Date(ba.last_visit_at),
      branch: ba.branch,
    }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const documents = ((patient.patient_documents ?? []) as any[])
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )
    .map((doc) => ({
      id: doc.id,
      organizationId: doc.organization_id,
      patientId: doc.patient_id,
      branchId: doc.branch_id,
      uploadedById: doc.uploaded_by_id,
      title: doc.title,
      category: doc.category as DocumentCategory,
      fileName: doc.file_name,
      storedKey: doc.stored_key,
      mimeType: doc.mime_type,
      fileSizeBytes: doc.file_size_bytes,
      notes: doc.notes,
      createdAt: new Date(doc.created_at),
      branch: doc.branch,
      uploadedBy: doc.uploaded_by
        ? {
            id: doc.uploaded_by.id,
            firstName: doc.uploaded_by.first_name,
            lastName: doc.uploaded_by.last_name,
            employeeCode: doc.uploaded_by.employee_code,
          }
        : null,
      canDownload: canAccessBranch(ctx, doc.branch_id),
    }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const appointments = ((patient.appointments ?? []) as any[])
    .sort(
      (a, b) =>
        new Date(b.scheduled_start).getTime() -
        new Date(a.scheduled_start).getTime()
    )
    .slice(0, 100)
    .map((apt) => ({
      id: apt.id,
      appointmentCode: apt.appointment_code,
      branchId: apt.branch_id,
      type: apt.type,
      status: apt.status,
      isWalkIn: apt.is_walk_in,
      scheduledStart: new Date(apt.scheduled_start),
      scheduledEnd: new Date(apt.scheduled_end),
      durationMinutes: apt.duration_minutes,
      reason: apt.reason,
      notes: apt.notes ?? null,
      cancellationReason: apt.cancellation_reason ?? null,
      branch: apt.branch,
      doctor: apt.doctor
        ? {
            id: String(apt.doctor.id),
            doctorCode: String(apt.doctor.doctor_code),
            firstName: String(apt.doctor.first_name),
            lastName: String(apt.doctor.last_name),
            specialization: String(apt.doctor.specialization),
          }
        : {
            id: "",
            doctorCode: "",
            firstName: "",
            lastName: "",
            specialization: "",
          },
      isAuthorizedBranch: canAccessBranch(ctx, apt.branch_id),
    }));

  return {
    ...mapPatientRow(patient),
    fullName: `${patient.first_name} ${patient.last_name}`,
    registeredBranch: patient.registered_branch,
    contacts,
    branchAccess,
    documents,
    appointments,
  };
}

export async function createPatient(
  ctx: AuthContext,
  input: CreatePatientInput,
  meta: RequestMeta
) {
  await assertBranchAccess(ctx, input.registeredBranchId);

  const normalizedPhone = normalizePhoneNumber(input.phone);
  if (normalizedPhone.length < 7) {
    throw new ValidationError("Phone number must contain at least 7 digits.");
  }

  const duplicates = await findDuplicatePatients(ctx.organizationId, {
    firstName: input.firstName,
    lastName: input.lastName,
    dateOfBirth: input.dateOfBirth,
    phone: input.phone,
    email: input.email,
  });

  const exactDuplicate = duplicates.find((d) => d.severity === "EXACT");
  if (exactDuplicate) {
    throw new ConflictError(
      `Duplicate patient detected: ${exactDuplicate.patient.firstName} ${exactDuplicate.patient.lastName} (${exactDuplicate.patient.patientCode}) already exists at ${exactDuplicate.patient.registeredBranch.name}. Open the existing centralized patient record instead of creating a duplicate.`
    );
  }

  if (duplicates.length > 0 && !input.allowPossibleDuplicate) {
    throw new ConflictError(
      `Possible duplicate patient found (${duplicates[0].patient.patientCode} — ${duplicates[0].patient.firstName} ${duplicates[0].patient.lastName}). Review the existing patient record or confirm creation if this is a different individual.`
    );
  }

  const supabase = createSupabaseAdminClient();
  const patientCode = await nextSequenceCode(
    ctx.organizationId,
    "PATIENT",
    "PAT",
    6
  );

  const patientId = crypto.randomUUID();
  const { data: created, error } = await supabase
    .from("patients")
    .insert({
      id: patientId,
      organization_id: ctx.organizationId,
      patient_code: patientCode,
      registered_branch_id: input.registeredBranchId,
      first_name: input.firstName,
      last_name: input.lastName,
      date_of_birth: new Date(input.dateOfBirth).toISOString(),
      gender: input.gender,
      phone: input.phone,
      normalized_phone: normalizedPhone,
      email: input.email ? input.email.toLowerCase() : null,
      address: input.address || null,
      city: input.city || null,
      blood_group: input.bloodGroup || null,
      status: input.status,
      notes: input.notes || null,
      medical_history: input.medicalHistory ?? {
        allergies: [],
        chronicConditions: [],
        currentMedications: [],
      },
      dental_history: input.dentalHistory ?? {},
      created_by_id: ctx.userId,
    })
    .select()
    .single();

  if (error || !created) {
    throw new Error(`Failed to create patient: ${error?.message}`);
  }

  await supabase.from("patient_branch_access").insert({
    id: crypto.randomUUID(),
    patient_id: created.id,
    branch_id: input.registeredBranchId,
    is_home_branch: true,
  });

  if (input.emergencyContact) {
    await supabase.from("patient_contacts").insert({
      id: crypto.randomUUID(),
      patient_id: created.id,
      name: input.emergencyContact.name,
      relationship: input.emergencyContact.relationship,
      phone: input.emergencyContact.phone,
      email: input.emergencyContact.email || null,
      is_emergency: input.emergencyContact.isEmergency,
      is_primary: input.emergencyContact.isPrimary,
      notes: input.emergencyContact.notes || null,
    });
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.registeredBranchId,
    actorUserId: ctx.userId,
    action: "PATIENT_REGISTERED",
    entityType: "Patient",
    entityId: created.id,
    summary: `Registered patient ${created.first_name} ${created.last_name} (${patientCode})`,
    newValues: {
      patientCode,
      firstName: created.first_name,
      lastName: created.last_name,
      phone: created.phone,
      registeredBranchId: created.registered_branch_id,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapPatientRow(created);
}

export async function updatePatient(
  ctx: AuthContext,
  patientId: string,
  input: UpdatePatientInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("patients")
    .select("*, patient_contacts ( * )")
    .eq("id", patientId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Patient record not found.");
  }

  const normalizedPhone = input.phone
    ? normalizePhoneNumber(input.phone)
    : existing.normalized_phone;

  if (input.phone || input.firstName || input.lastName || input.dateOfBirth) {
    const duplicates = await findDuplicatePatients(
      ctx.organizationId,
      {
        firstName: input.firstName ?? existing.first_name,
        lastName: input.lastName ?? existing.last_name,
        dateOfBirth: input.dateOfBirth ?? existing.date_of_birth,
        phone: input.phone ?? existing.phone,
        email: input.email ?? existing.email,
      },
      { excludePatientId: patientId }
    );
    const exact = duplicates.find((d) => d.severity === "EXACT");
    if (exact) {
      throw new ConflictError(
        `Update conflicts with existing patient ${exact.patient.patientCode} (${exact.patient.firstName} ${exact.patient.lastName}).`
      );
    }
  }

  const auditBranchId = ctx.activeBranchId ?? existing.registered_branch_id;
  const nowIso = new Date().toISOString();
  const updatePayload: Record<string, unknown> = { updated_at: nowIso };
  if (input.firstName !== undefined) updatePayload.first_name = input.firstName;
  if (input.lastName !== undefined) updatePayload.last_name = input.lastName;
  if (input.dateOfBirth !== undefined) {
    updatePayload.date_of_birth = new Date(input.dateOfBirth).toISOString();
  }
  if (input.gender !== undefined) updatePayload.gender = input.gender;
  if (input.phone !== undefined) {
    updatePayload.phone = input.phone;
    updatePayload.normalized_phone = normalizedPhone;
  }
  if (input.email !== undefined) {
    updatePayload.email = input.email ? input.email.toLowerCase() : null;
  }
  if (input.address !== undefined) updatePayload.address = input.address || null;
  if (input.city !== undefined) updatePayload.city = input.city || null;
  if (input.bloodGroup !== undefined) updatePayload.blood_group = input.bloodGroup || null;
  if (input.status !== undefined) updatePayload.status = input.status;
  if (input.notes !== undefined) updatePayload.notes = input.notes || null;
  if (input.medicalHistory !== undefined) updatePayload.medical_history = input.medicalHistory;
  if (input.dentalHistory !== undefined) updatePayload.dental_history = input.dentalHistory;

  const { data: updated, error } = await supabase
    .from("patients")
    .update(updatePayload)
    .eq("id", patientId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to update patient: ${error?.message}`);
  }

  if (input.emergencyContact) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const contacts = ((existing.patient_contacts ?? []) as any[]).sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary)
    );
    const primaryContact = contacts[0];
    if (primaryContact) {
      await supabase
        .from("patient_contacts")
        .update({
          name: input.emergencyContact.name,
          relationship: input.emergencyContact.relationship,
          phone: input.emergencyContact.phone,
          email: input.emergencyContact.email || null,
          notes: input.emergencyContact.notes || null,
          updated_at: nowIso,
        })
        .eq("id", primaryContact.id);
    } else {
      await supabase.from("patient_contacts").insert({
        id: crypto.randomUUID(),
        patient_id: patientId,
        name: input.emergencyContact.name,
        relationship: input.emergencyContact.relationship,
        phone: input.emergencyContact.phone,
        email: input.emergencyContact.email || null,
        is_emergency: true,
        is_primary: true,
        notes: input.emergencyContact.notes || null,
      });
    }
  }

  if (ctx.activeBranchId && canAccessBranch(ctx, ctx.activeBranchId)) {
    await supabase.from("patient_branch_access").upsert(
      {
        id: crypto.randomUUID(),
        patient_id: patientId,
        branch_id: ctx.activeBranchId,
        is_home_branch: false,
        last_visit_at: nowIso,
      },
      { onConflict: "patient_id,branch_id" }
    );
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: auditBranchId,
    actorUserId: ctx.userId,
    action:
      input.status && input.status !== existing.status
        ? "PATIENT_STATUS_CHANGED"
        : "PATIENT_UPDATED",
    entityType: "Patient",
    entityId: patientId,
    summary: `Updated patient record ${updated.first_name} ${updated.last_name} (${updated.patient_code})`,
    previousValues: {
      firstName: existing.first_name,
      lastName: existing.last_name,
      phone: existing.phone,
      status: existing.status,
    },
    newValues: {
      firstName: updated.first_name,
      lastName: updated.last_name,
      phone: updated.phone,
      status: updated.status,
      medicalHistoryUpdated: Boolean(input.medicalHistory),
      dentalHistoryUpdated: Boolean(input.dentalHistory),
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return mapPatientRow(updated);
}

export async function uploadPatientDocument(
  ctx: AuthContext,
  params: {
    patientId: string;
    branchId: string;
    title: string;
    category: DocumentCategory;
    notes?: string;
    fileName: string;
    mimeType: string;
    buffer: Buffer;
  },
  meta: RequestMeta
) {
  await assertBranchAccess(ctx, params.branchId);
  const supabase = createSupabaseAdminClient();

  const { data: patient } = await supabase
    .from("patients")
    .select("id, patient_code, first_name, last_name")
    .eq("id", params.patientId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!patient) {
    throw new NotFoundError("Patient record not found.");
  }

  const { storedKey, sanitizedName } = await savePrivatePatientDocument({
    organizationId: ctx.organizationId,
    patientId: patient.id,
    originalName: params.fileName,
    mimeType: params.mimeType,
    buffer: params.buffer,
  });

  try {
    const docId = crypto.randomUUID();
    const { data: doc, error } = await supabase
      .from("patient_documents")
      .insert({
        id: docId,
        organization_id: ctx.organizationId,
        patient_id: patient.id,
        branch_id: params.branchId,
        uploaded_by_id: ctx.userId,
        title: params.title,
        category: params.category,
        file_name: sanitizedName,
        stored_key: storedKey,
        mime_type: params.mimeType,
        file_size_bytes: params.buffer.byteLength,
        notes: params.notes || null,
      })
      .select(
        `
        *,
        branch:branches ( id, code, name ),
        uploaded_by:users ( id, first_name, last_name, employee_code )
      `
      )
      .single();

    if (error || !doc) {
      throw new Error(`Failed to save document metadata: ${error?.message}`);
    }

    await supabase.from("patient_branch_access").upsert(
      {
        id: crypto.randomUUID(),
        patient_id: patient.id,
        branch_id: params.branchId,
        is_home_branch: false,
        last_visit_at: new Date().toISOString(),
      },
      { onConflict: "patient_id,branch_id" }
    );

    await recordAuditLog({
      organizationId: ctx.organizationId,
      branchId: params.branchId,
      actorUserId: ctx.userId,
      action: "PATIENT_DOCUMENT_UPLOADED",
      entityType: "PatientDocument",
      entityId: doc.id,
      summary: `Uploaded ${params.category} document "${doc.title}" for ${patient.patient_code}`,
      newValues: {
        patientId: patient.id,
        title: doc.title,
        category: doc.category,
        fileName: doc.file_name,
        fileSizeBytes: doc.file_size_bytes,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return doc;
  } catch (err) {
    await deletePrivateFile(storedKey);
    throw err;
  }
}

export async function getPatientDocumentDownloadUrl(
  ctx: AuthContext,
  patientId: string,
  documentId: string
) {
  const supabase = createSupabaseAdminClient();
  const { data: doc } = await supabase
    .from("patient_documents")
    .select("*")
    .eq("id", documentId)
    .eq("patient_id", patientId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!doc) {
    throw new NotFoundError("Patient document not found.");
  }

  await assertBranchAccess(ctx, doc.branch_id);
  const signedUrl = await getPatientDocumentSignedUrl(
    doc.stored_key,
    doc.file_name,
    120
  );
  return { doc, signedUrl };
}

export async function deletePatientDocument(
  ctx: AuthContext,
  patientId: string,
  documentId: string,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: doc } = await supabase
    .from("patient_documents")
    .select("*")
    .eq("id", documentId)
    .eq("patient_id", patientId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!doc) {
    throw new NotFoundError("Patient document not found.");
  }

  await assertBranchAccess(ctx, doc.branch_id);

  await supabase.from("patient_documents").delete().eq("id", doc.id);
  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: doc.branch_id,
    actorUserId: ctx.userId,
    action: "PATIENT_DOCUMENT_DELETED",
    entityType: "PatientDocument",
    entityId: doc.id,
    summary: `Deleted patient document "${doc.title}" (${doc.file_name})`,
    previousValues: {
      patientId: doc.patient_id,
      title: doc.title,
      fileName: doc.file_name,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  await deletePrivateFile(doc.stored_key);
}

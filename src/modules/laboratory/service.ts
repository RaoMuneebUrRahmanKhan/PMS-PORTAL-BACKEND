import crypto from "node:crypto";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  assertBranchAccess,
  resolveScopedBranchIds,
  type AuthContext,
} from "@/lib/permissions-core";
import {
  nextSequenceCode,
  recordAuditLog,
  type RequestMeta,
} from "@/lib/audit";
import { NotFoundError } from "@/lib/errors";
import {
  createLabOrderSchema,
  updateLabOrderStatusSchema,
} from "./schemas";

export type CreateLabOrderInput = z.infer<typeof createLabOrderSchema>;
export type UpdateLabOrderStatusInput = z.infer<typeof updateLabOrderStatusSchema>;

export async function listLabOrders(
  ctx: AuthContext,
  filters?: { branchId?: string; status?: string }
) {
  const supabase = createSupabaseAdminClient();
  const scopedBranchIds = resolveScopedBranchIds(ctx, filters?.branchId);

  let q = supabase
    .from("lab_orders")
    .select(
      `
      *,
      patient:patients ( id, patient_code, first_name, last_name ),
      doctor:doctors ( id, first_name, last_name ),
      branch:branches ( id, code, name )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .limit(60);

  if (scopedBranchIds !== null) {
    if (scopedBranchIds.length === 0) return [];
    q = q.in("branch_id", scopedBranchIds);
  }
  if (filters?.status && filters.status !== "ALL") {
    q = q.eq("status", filters.status);
  }

  const { data, error } = await q;
  if (error) {
    throw new Error(`Failed to list lab orders: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((o: any) => ({
    id: o.id as string,
    labOrderCode: o.lab_order_code as string,
    labName: o.lab_name as string,
    workType: o.work_type as string,
    toothNumbers: (o.tooth_numbers as string | null) ?? null,
    shade: (o.shade as string | null) ?? null,
    material: (o.material as string | null) ?? null,
    status: o.status as string,
    cost: o.cost as number,
    dueDate: o.due_date ? new Date(o.due_date) : null,
    deliveredAt: o.delivered_at ? new Date(o.delivered_at) : null,
    notes: (o.notes as string | null) ?? null,
    createdAt: new Date(o.created_at),
    patient: o.patient
      ? {
          id: o.patient.id,
          patientCode: o.patient.patient_code,
          firstName: o.patient.first_name,
          lastName: o.patient.last_name,
        }
      : null,
    doctor: o.doctor
      ? { id: o.doctor.id, firstName: o.doctor.first_name, lastName: o.doctor.last_name }
      : null,
    branch: o.branch
      ? { id: o.branch.id, code: o.branch.code, name: o.branch.name }
      : null,
  }));
}

export async function createLabOrder(
  ctx: AuthContext,
  input: CreateLabOrderInput,
  meta: RequestMeta
) {
  assertBranchAccess(ctx, input.branchId);
  const supabase = createSupabaseAdminClient();

  const labOrderCode = await nextSequenceCode(
    ctx.organizationId,
    "LAB_ORDER",
    "LAB",
    6
  );
  const id = crypto.randomUUID();

  const { error } = await supabase.from("lab_orders").insert({
    id,
    organization_id: ctx.organizationId,
    branch_id: input.branchId,
    lab_order_code: labOrderCode,
    patient_id: input.patientId,
    doctor_id: input.doctorId,
    lab_name: input.labName,
    work_type: input.workType,
    tooth_numbers: input.toothNumbers || null,
    shade: input.shade || null,
    material: input.material || null,
    status: "ORDERED",
    cost: input.cost ?? 0,
    due_date: input.dueDate || null,
    notes: input.notes || null,
  });

  if (error) {
    throw new Error(`Failed to create lab order: ${error.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: "LAB_ORDER_CREATED",
    entityType: "LabOrder",
    entityId: id,
    summary: `Created lab order ${labOrderCode} (${input.workType} · ${input.labName})`,
    newValues: { labOrderCode, workType: input.workType, labName: input.labName },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id, labOrderCode };
}

export async function updateLabOrderStatus(
  ctx: AuthContext,
  orderId: string,
  input: UpdateLabOrderStatusInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("lab_orders")
    .select("id, branch_id, lab_order_code, status")
    .eq("id", orderId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!existing) throw new NotFoundError("Lab order not found.");
  assertBranchAccess(ctx, existing.branch_id);

  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from("lab_orders")
    .update({
      status: input.status,
      delivered_at: input.status === "DELIVERED_TO_PATIENT" ? nowIso : null,
      notes: input.notes ?? undefined,
      updated_at: nowIso,
    })
    .eq("id", orderId);

  if (error) {
    throw new Error(`Failed to update lab order: ${error.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: existing.branch_id,
    actorUserId: ctx.userId,
    action: "LAB_ORDER_UPDATED",
    entityType: "LabOrder",
    entityId: orderId,
    summary: `Updated lab order ${existing.lab_order_code} to ${input.status}`,
    previousValues: { status: existing.status },
    newValues: { status: input.status },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id: orderId, status: input.status };
}

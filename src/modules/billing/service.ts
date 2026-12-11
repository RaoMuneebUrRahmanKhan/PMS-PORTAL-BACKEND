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
import { NotFoundError, ValidationError } from "@/lib/errors";
import { calculateInvoiceTotals } from "./calculations";
import { createInvoiceSchema, recordPaymentSchema } from "./schemas";

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export async function listInvoices(
  ctx: AuthContext,
  filters?: { branchId?: string; patientId?: string; status?: string }
) {
  const supabase = createSupabaseAdminClient();
  const scopedBranchIds = resolveScopedBranchIds(ctx, filters?.branchId);

  let q = supabase
    .from("invoices")
    .select(
      `
      *,
      patient:patients ( id, patient_code, first_name, last_name, phone ),
      branch:branches ( id, code, name ),
      items:invoice_items ( * ),
      payments:payments ( * )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .limit(60);

  if (scopedBranchIds !== null) {
    if (scopedBranchIds.length === 0) return [];
    q = q.in("branch_id", scopedBranchIds);
  }
  if (filters?.patientId) q = q.eq("patient_id", filters.patientId);
  if (filters?.status && filters.status !== "ALL") q = q.eq("status", filters.status);

  const { data, error } = await q;
  if (error) {
    throw new Error(`Failed to list invoices: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((inv: any) => ({
    id: inv.id as string,
    invoiceCode: inv.invoice_code as string,
    branchId: inv.branch_id as string,
    patientId: inv.patient_id as string,
    subtotal: inv.subtotal as number,
    discount: inv.discount as number,
    tax: inv.tax as number,
    total: inv.total as number,
    paidAmount: inv.paid_amount as number,
    balanceDue: inv.balance_due as number,
    status: inv.status as string,
    notes: (inv.notes as string | null) ?? null,
    createdAt: new Date(inv.created_at),
    patient: inv.patient
      ? {
          id: inv.patient.id,
          patientCode: inv.patient.patient_code,
          firstName: inv.patient.first_name,
          lastName: inv.patient.last_name,
          phone: inv.patient.phone,
        }
      : null,
    branch: inv.branch
      ? { id: inv.branch.id, code: inv.branch.code, name: inv.branch.name }
      : null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: (inv.items ?? []).map((it: any) => ({
      id: it.id as string,
      description: it.description as string,
      toothNumber: (it.tooth_number as string | null) ?? null,
      quantity: it.quantity as number,
      unitPrice: it.unit_price as number,
      discount: it.discount as number,
      lineTotal: it.line_total as number,
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    payments: (inv.payments ?? []).map((p: any) => ({
      id: p.id as string,
      amount: p.amount as number,
      method: p.method as string,
      referenceNumber: (p.reference_number as string | null) ?? null,
      isRefund: Boolean(p.is_refund),
      paidAt: new Date(p.paid_at),
    })),
  }));
}

export async function createInvoice(
  ctx: AuthContext,
  input: CreateInvoiceInput,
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

  const totals = calculateInvoiceTotals({
    items: input.items.map((it) => ({
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      discount: it.discount,
    })),
    invoiceDiscount: input.invoiceDiscount,
    tax: input.tax,
  });

  const invoiceCode = await nextSequenceCode(
    ctx.organizationId,
    "INVOICE",
    "INV",
    6
  );
  const invoiceId = crypto.randomUUID();

  const { error: invErr } = await supabase.from("invoices").insert({
    id: invoiceId,
    organization_id: ctx.organizationId,
    branch_id: input.branchId,
    invoice_code: invoiceCode,
    patient_id: input.patientId,
    appointment_id: input.appointmentId || null,
    treatment_plan_id: input.treatmentPlanId || null,
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total,
    paid_amount: 0,
    balance_due: totals.total,
    status: totals.total === 0 ? "PAID" : "ISSUED",
    due_date: input.dueDate || null,
    notes: input.notes || null,
    created_by_id: ctx.userId,
  });

  if (invErr) {
    throw new Error(`Failed to create invoice: ${invErr.message}`);
  }

  const itemRows = input.items.map((it) => {
    const qty = Math.max(1, Math.floor(it.quantity));
    const unit = Math.max(0, Math.round(it.unitPrice));
    const disc = Math.min(qty * unit, Math.max(0, Math.round(it.discount ?? 0)));
    return {
      id: crypto.randomUUID(),
      invoice_id: invoiceId,
      description: it.description,
      tooth_number: it.toothNumber || null,
      quantity: qty,
      unit_price: unit,
      discount: disc,
      line_total: qty * unit - disc,
    };
  });

  const { error: itemsErr } = await supabase.from("invoice_items").insert(itemRows);
  if (itemsErr) {
    throw new Error(`Failed to save invoice items: ${itemsErr.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: "INVOICE_CREATED",
    entityType: "Invoice",
    entityId: invoiceId,
    summary: `Issued invoice ${invoiceCode} for ${patient.patient_code} (PKR ${totals.total})`,
    newValues: { invoiceCode, total: totals.total },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id: invoiceId, invoiceCode, total: totals.total };
}

export async function recordInvoicePayment(
  ctx: AuthContext,
  invoiceId: string,
  input: RecordPaymentInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();

  const { data: inv } = await supabase
    .from("invoices")
    .select("id, branch_id, invoice_code, organization_id")
    .eq("id", invoiceId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!inv) throw new NotFoundError("Invoice not found.");
  assertBranchAccess(ctx, inv.branch_id);

  const paymentId = crypto.randomUUID();
  const { data: result, error } = await supabase.rpc(
    "record_invoice_payment_atomic",
    {
      p_payment_id: paymentId,
      p_organization_id: ctx.organizationId,
      p_invoice_id: invoiceId,
      p_amount: input.amount,
      p_method: input.method,
      p_reference_number: input.referenceNumber || null,
      p_is_refund: input.isRefund,
      p_notes: input.notes || null,
      p_received_by_id: ctx.userId,
    }
  );

  if (error) {
    if (error.message.includes("VALIDATION:")) {
      throw new ValidationError(error.message.replace(/^.*VALIDATION:\s*/, ""));
    }
    if (error.message.includes("NOT_FOUND:")) {
      throw new NotFoundError(error.message.replace(/^.*NOT_FOUND:\s*/, ""));
    }
    throw new Error(`Failed to record payment: ${error.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: inv.branch_id,
    actorUserId: ctx.userId,
    action: input.isRefund ? "PAYMENT_REFUNDED" : "PAYMENT_RECORDED",
    entityType: "Invoice",
    entityId: invoiceId,
    summary: `${input.isRefund ? "Refunded" : "Recorded"} PKR ${input.amount} (${input.method}) on ${inv.invoice_code}`,
    newValues: result,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return result;
}

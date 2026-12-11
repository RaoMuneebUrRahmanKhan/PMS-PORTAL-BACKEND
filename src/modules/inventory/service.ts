import crypto from "node:crypto";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  assertBranchAccess,
  resolveScopedBranchIds,
  type AuthContext,
} from "@/lib/permissions-core";
import { recordAuditLog, type RequestMeta } from "@/lib/audit";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  addBatchStockSchema,
  createInventoryItemSchema,
  dispenseMedicationSchema,
  transferStockSchema,
} from "./schemas";

export type CreateInventoryItemInput = z.infer<typeof createInventoryItemSchema>;
export type AddBatchStockInput = z.infer<typeof addBatchStockSchema>;
export type DispenseMedicationInput = z.infer<typeof dispenseMedicationSchema>;
export type TransferStockInput = z.infer<typeof transferStockSchema>;

export async function listInventoryOverview(
  ctx: AuthContext,
  options?: { medicationsOnly?: boolean; branchId?: string }
) {
  const supabase = createSupabaseAdminClient();
  const scopedBranchIds = resolveScopedBranchIds(ctx, options?.branchId);

  let itemQuery = supabase
    .from("inventory_items")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (options?.medicationsOnly) {
    itemQuery = itemQuery.eq("is_medication", true);
  }

  let batchQuery = supabase
    .from("inventory_batches")
    .select(
      `
      *,
      item:inventory_items ( id, sku, name, category, is_medication, unit, reorder_level, selling_price ),
      branch:branches ( id, code, name )
    `
    )
    .eq("organization_id", ctx.organizationId)
    .order("expiry_date", { ascending: true });

  if (scopedBranchIds !== null) {
    if (scopedBranchIds.length === 0) {
      const { data: itemsOnly } = await itemQuery;
      return { items: itemsOnly ?? [], batches: [] };
    }
    batchQuery = batchQuery.in("branch_id", scopedBranchIds);
  }

  const [{ data: items, error: itemErr }, { data: batches, error: batchErr }] =
    await Promise.all([itemQuery, batchQuery]);

  if (itemErr) throw new Error(`Failed to list items: ${itemErr.message}`);
  if (batchErr) throw new Error(`Failed to list batches: ${batchErr.message}`);

  const filteredBatches = options?.medicationsOnly
    ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (batches ?? []).filter((b: any) => b.item?.is_medication)
    : (batches ?? []);

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: (items ?? []).map((it: any) => ({
      id: it.id as string,
      sku: it.sku as string,
      name: it.name as string,
      category: it.category as string,
      isMedication: Boolean(it.is_medication),
      unit: it.unit as string,
      reorderLevel: it.reorder_level as number,
      unitCost: it.unit_cost as number,
      sellingPrice: it.selling_price as number,
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    batches: filteredBatches.map((b: any) => ({
      id: b.id as string,
      branchId: b.branch_id as string,
      itemId: b.item_id as string,
      batchNumber: b.batch_number as string,
      quantity: b.quantity as number,
      expiryDate: b.expiry_date ? new Date(b.expiry_date) : null,
      item: b.item
        ? {
            id: b.item.id,
            sku: b.item.sku,
            name: b.item.name,
            category: b.item.category,
            isMedication: Boolean(b.item.is_medication),
            unit: b.item.unit,
            reorderLevel: b.item.reorder_level,
            sellingPrice: b.item.selling_price,
          }
        : null,
      branch: b.branch
        ? { id: b.branch.id, code: b.branch.code, name: b.branch.name }
        : null,
    })),
  };
}

export async function createInventoryItem(
  ctx: AuthContext,
  input: CreateInventoryItemInput,
  meta: RequestMeta
) {
  const supabase = createSupabaseAdminClient();
  const normalizedSku = input.sku.toUpperCase();

  const { data: existing } = await supabase
    .from("inventory_items")
    .select("id")
    .eq("organization_id", ctx.organizationId)
    .eq("sku", normalizedSku)
    .maybeSingle();

  if (existing) {
    throw new ConflictError(`SKU ${normalizedSku} already exists.`);
  }

  const id = crypto.randomUUID();
  const { error } = await supabase.from("inventory_items").insert({
    id,
    organization_id: ctx.organizationId,
    sku: normalizedSku,
    name: input.name,
    category: input.category,
    is_medication: input.isMedication,
    unit: input.unit,
    reorder_level: input.reorderLevel,
    unit_cost: input.unitCost,
    selling_price: input.sellingPrice,
  });

  if (error) {
    throw new Error(`Failed to create catalog item: ${error.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: ctx.activeBranchId,
    actorUserId: ctx.userId,
    action: "INVENTORY_ITEM_CREATED",
    entityType: "InventoryItem",
    entityId: id,
    summary: `Added ${input.isMedication ? "medication" : "supply"} ${normalizedSku} (${input.name})`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id, sku: normalizedSku };
}

export async function addInventoryBatch(
  ctx: AuthContext,
  input: AddBatchStockInput,
  meta: RequestMeta
) {
  assertBranchAccess(ctx, input.branchId);
  const supabase = createSupabaseAdminClient();

  const id = crypto.randomUUID();
  const { error } = await supabase.from("inventory_batches").insert({
    id,
    organization_id: ctx.organizationId,
    branch_id: input.branchId,
    item_id: input.itemId,
    batch_number: input.batchNumber,
    quantity: input.quantity,
    expiry_date: input.expiryDate || null,
  });

  if (error) {
    throw new Error(`Failed to add stock batch: ${error.message}`);
  }

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: "STOCK_BATCH_ADDED",
    entityType: "InventoryBatch",
    entityId: id,
    summary: `Received ${input.quantity} units (Batch ${input.batchNumber})`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { id };
}

export async function dispenseMedication(
  ctx: AuthContext,
  input: DispenseMedicationInput,
  meta: RequestMeta
) {
  assertBranchAccess(ctx, input.branchId);
  const supabase = createSupabaseAdminClient();

  const { data: batch } = await supabase
    .from("inventory_batches")
    .select("*, item:inventory_items(name, sku)")
    .eq("id", input.batchId)
    .eq("organization_id", ctx.organizationId)
    .eq("branch_id", input.branchId)
    .maybeSingle();

  if (!batch) throw new NotFoundError("Medication batch not found in this branch.");

  if (batch.expiry_date && new Date(batch.expiry_date).getTime() <= Date.now()) {
    throw new ValidationError(
      `Expired batch blocked: Batch ${batch.batch_number} expired on ${new Date(batch.expiry_date).toLocaleDateString()}.`
    );
  }

  if (batch.quantity < input.quantity) {
    throw new ValidationError(
      `Insufficient stock in batch ${batch.batch_number} (available: ${batch.quantity}).`
    );
  }

  const nextQty = batch.quantity - input.quantity;
  const { error } = await supabase
    .from("inventory_batches")
    .update({ quantity: nextQty, updated_at: new Date().toISOString() })
    .eq("id", batch.id);

  if (error) {
    throw new Error(`Failed to dispense medication: ${error.message}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const itemName = (batch.item as any)?.name ?? "Medication";
  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorUserId: ctx.userId,
    action: "PHARMACY_DISPENSED",
    entityType: "InventoryBatch",
    entityId: batch.id,
    summary: `Dispensed ${input.quantity}x ${itemName} (Batch ${batch.batch_number})`,
    previousValues: { quantity: batch.quantity },
    newValues: { quantity: nextQty, patientId: input.patientId || null },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { batchId: batch.id, remainingQuantity: nextQty };
}

export async function transferBranchStock(
  ctx: AuthContext,
  input: TransferStockInput,
  meta: RequestMeta
) {
  assertBranchAccess(ctx, input.targetBranchId);
  const supabase = createSupabaseAdminClient();

  const { data: src } = await supabase
    .from("inventory_batches")
    .select("*")
    .eq("id", input.sourceBatchId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!src) throw new NotFoundError("Source batch not found.");
  assertBranchAccess(ctx, src.branch_id);

  if (src.branch_id === input.targetBranchId) {
    throw new ValidationError("Source and target branches must be different.");
  }
  if (src.quantity < input.quantity) {
    throw new ValidationError(`Insufficient stock to transfer (available: ${src.quantity}).`);
  }

  const { error: decErr } = await supabase
    .from("inventory_batches")
    .update({
      quantity: src.quantity - input.quantity,
      updated_at: new Date().toISOString(),
    })
    .eq("id", src.id);

  if (decErr) throw new Error(`Transfer deduction failed: ${decErr.message}`);

  const destId = crypto.randomUUID();
  const { error: incErr } = await supabase.from("inventory_batches").insert({
    id: destId,
    organization_id: ctx.organizationId,
    branch_id: input.targetBranchId,
    item_id: src.item_id,
    batch_number: src.batch_number,
    quantity: input.quantity,
    expiry_date: src.expiry_date,
  });

  if (incErr) throw new Error(`Transfer destination insert failed: ${incErr.message}`);

  await recordAuditLog({
    organizationId: ctx.organizationId,
    branchId: src.branch_id,
    actorUserId: ctx.userId,
    action: "STOCK_TRANSFERRED",
    entityType: "InventoryBatch",
    entityId: src.id,
    summary: `Transferred ${input.quantity} units (Batch ${src.batch_number}) to branch ${input.targetBranchId}`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { sourceBatchId: src.id, destinationBatchId: destId };
}

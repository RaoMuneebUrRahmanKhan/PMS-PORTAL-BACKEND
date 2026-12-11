import { z } from "zod";

export const createInventoryItemSchema = z.object({
  sku: z.string().trim().min(2, "SKU is required").max(40),
  name: z.string().trim().min(2, "Item name is required").max(150),
  category: z.string().trim().min(2, "Category is required").max(80),
  isMedication: z.boolean().default(false),
  unit: z.string().trim().min(1).max(20).default("pcs"),
  reorderLevel: z.number().int().min(0).default(10),
  unitCost: z.number().int().min(0).default(0),
  sellingPrice: z.number().int().min(0).default(0),
});

export const addBatchStockSchema = z.object({
  branchId: z.string().min(1, "Branch is required"),
  itemId: z.string().min(1, "Item is required"),
  batchNumber: z.string().trim().min(1, "Batch number is required").max(60),
  quantity: z.number().int().min(1, "Quantity must be at least 1"),
  expiryDate: z.string().optional().nullable(),
});

export const dispenseMedicationSchema = z.object({
  branchId: z.string().min(1, "Branch is required"),
  batchId: z.string().min(1, "Batch is required"),
  quantity: z.number().int().min(1, "Quantity must be at least 1"),
  patientId: z.string().optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
});

export const transferStockSchema = z.object({
  sourceBatchId: z.string().min(1, "Source batch is required"),
  targetBranchId: z.string().min(1, "Target branch is required"),
  quantity: z.number().int().min(1, "Quantity must be at least 1"),
});

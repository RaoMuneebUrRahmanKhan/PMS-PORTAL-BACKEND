import { z } from "zod";

export const invoiceItemSchema = z.object({
  description: z.string().trim().min(2, "Description is required").max(200),
  toothNumber: z.string().trim().max(8).optional().nullable(),
  quantity: z.number().int().min(1).default(1),
  unitPrice: z.number().int().min(0),
  discount: z.number().int().min(0).default(0),
});

export const createInvoiceSchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  branchId: z.string().min(1, "Branch is required"),
  appointmentId: z.string().optional().nullable(),
  treatmentPlanId: z.string().optional().nullable(),
  invoiceDiscount: z.number().int().min(0).default(0),
  tax: z.number().int().min(0).default(0),
  dueDate: z.string().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z.array(invoiceItemSchema).min(1, "Add at least one line item"),
});

export const recordPaymentSchema = z.object({
  amount: z.number().int().min(1, "Amount must be at least 1 PKR"),
  method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "ONLINE", "INSURANCE"]).default("CASH"),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  isRefund: z.boolean().default(false),
  notes: z.string().trim().max(500).optional().nullable(),
});

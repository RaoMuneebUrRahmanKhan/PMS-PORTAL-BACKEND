import { z } from "zod";

export const labOrderStatusEnum = z.enum([
  "ORDERED",
  "IN_PROGRESS",
  "TRIAL_READY",
  "RECEIVED",
  "DELIVERED_TO_PATIENT",
  "CANCELLED",
]);

export const createLabOrderSchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  doctorId: z.string().min(1, "Doctor is required"),
  branchId: z.string().min(1, "Branch is required"),
  labName: z.string().trim().min(2, "Lab / vendor name is required").max(150),
  workType: z.string().trim().min(2, "Work type is required").max(150),
  toothNumbers: z.string().trim().max(50).optional().nullable(),
  shade: z.string().trim().max(40).optional().nullable(),
  material: z.string().trim().max(80).optional().nullable(),
  cost: z.number().int().min(0).default(0),
  dueDate: z.string().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const updateLabOrderStatusSchema = z.object({
  status: labOrderStatusEnum,
  notes: z.string().trim().max(500).optional().nullable(),
});

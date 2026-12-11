import { z } from "zod";

export const toothConditionEnum = z.enum([
  "HEALTHY",
  "CARIES",
  "FILLED",
  "CROWN",
  "ROOT_CANAL",
  "EXTRACTED",
  "MISSING",
  "IMPLANT",
  "BRIDGE",
  "FRACTURED",
  "IMPACT_TOOTH",
]);

export const odontogramEntrySchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  branchId: z.string().min(1, "Branch is required"),
  doctorId: z.string().optional().nullable(),
  toothNumber: z.string().trim().min(1, "Tooth number is required").max(8),
  surface: z.string().trim().max(12).optional().nullable(),
  condition: toothConditionEnum,
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const consultationSchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  branchId: z.string().min(1, "Branch is required"),
  doctorId: z.string().min(1, "Doctor is required"),
  appointmentId: z.string().optional().nullable(),
  chiefComplaint: z.string().trim().min(2, "Chief complaint is required").max(2000),
  clinicalFindings: z.string().trim().max(4000).optional().nullable(),
  diagnosis: z.string().trim().max(2000).optional().nullable(),
  vitals: z
    .object({
      bloodPressure: z.string().trim().max(30).optional(),
      pulseBpm: z.number().int().min(20).max(260).optional(),
      temperatureC: z.number().min(30).max(45).optional(),
    })
    .optional()
    .nullable(),
  followUpNotes: z.string().trim().max(2000).optional().nullable(),
  nextVisitDate: z.string().datetime().optional().nullable(),
});

export const treatmentPlanItemSchema = z.object({
  procedureName: z.string().trim().min(2, "Procedure name is required").max(200),
  toothNumber: z.string().trim().max(8).optional().nullable(),
  surface: z.string().trim().max(12).optional().nullable(),
  estimatedFee: z.number().int().min(0),
  discount: z.number().int().min(0).default(0),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const treatmentPlanSchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  branchId: z.string().min(1, "Branch is required"),
  doctorId: z.string().min(1, "Doctor is required"),
  title: z.string().trim().min(2, "Plan title is required").max(200),
  notes: z.string().trim().max(2000).optional().nullable(),
  items: z.array(treatmentPlanItemSchema).min(1, "Add at least one procedure"),
});

export const prescriptionItemSchema = z.object({
  medicationName: z.string().trim().min(2, "Medication name is required").max(200),
  dosage: z.string().trim().min(1, "Dosage is required").max(100),
  frequency: z.string().trim().min(1, "Frequency is required").max(100),
  duration: z.string().trim().min(1, "Duration is required").max(100),
  route: z.string().trim().max(50).default("Oral"),
  instructions: z.string().trim().max(500).optional().nullable(),
});

export const prescriptionSchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  branchId: z.string().min(1, "Branch is required"),
  doctorId: z.string().min(1, "Doctor is required"),
  consultationId: z.string().optional().nullable(),
  diagnosis: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z.array(prescriptionItemSchema).min(1, "Add at least one medication"),
});

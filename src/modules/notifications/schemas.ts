import { z } from "zod";

export const notificationChannelEnum = z.enum(["WHATSAPP", "SMS", "EMAIL"]);
export const notificationTemplateCodeEnum = z.enum([
  "APPOINTMENT_CONFIRMATION",
  "APPOINTMENT_REMINDER_24H",
  "FOLLOW_UP",
]);

export const sendNotificationSchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  branchId: z.string().min(1, "Branch is required"),
  appointmentId: z.string().optional().nullable(),
  channel: notificationChannelEnum.default("WHATSAPP"),
  templateCode: notificationTemplateCodeEnum.default("APPOINTMENT_REMINDER_24H"),
  customMessage: z.string().trim().max(2000).optional().nullable(),
});

export const upsertTemplateSchema = z.object({
  code: notificationTemplateCodeEnum,
  name: z.string().trim().min(2).max(120),
  channel: notificationChannelEnum,
  subject: z.string().trim().max(200).optional().nullable(),
  body: z.string().trim().min(5, "Template body is required").max(2000),
  isActive: z.boolean().default(true),
});

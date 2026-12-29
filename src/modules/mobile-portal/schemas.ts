import { z } from "zod";
import { passwordPolicySchema } from "@/lib/password";

export const patientRegisterSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().min(1, "Last name is required").max(80),
  dateOfBirth: z.string().min(4, "Date of birth is required"),
  gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]),
  phone: z.string().trim().min(7, "Valid phone number is required").max(25),
  email: z.string().trim().email("Valid email is required").optional().or(z.literal("")),
  branchId: z.string().trim().min(1, "Preferred branch is required"),
  password: passwordPolicySchema,
  existingPatientCode: z.string().trim().optional(),
  otpCode: z.string().trim().length(6).optional(),
  deviceName: z.string().trim().max(120).optional(),
  platform: z.enum(["ios", "android"]).optional(),
});

export const patientLoginSchema = z.object({
  identifier: z.string().trim().min(3, "Email or phone number is required"),
  password: z.string().min(1, "Password is required"),
  deviceName: z.string().trim().max(120).optional(),
  platform: z.enum(["ios", "android"]).optional(),
});

export const patientRefreshSchema = z.object({
  refreshToken: z.string().min(16, "Refresh token is required"),
});

export const requestOtpSchema = z.object({
  target: z.string().trim().min(5, "Phone or email is required"),
  channel: z.enum(["SMS", "EMAIL", "WHATSAPP"]).default("SMS"),
  purpose: z.enum(["REGISTER", "LINK_ACCOUNT", "RESET_PASSWORD", "VERIFY_CONTACT"]),
});

export const verifyOtpSchema = z.object({
  target: z.string().trim().min(5),
  purpose: z.enum(["REGISTER", "LINK_ACCOUNT", "RESET_PASSWORD", "VERIFY_CONTACT"]),
  code: z.string().trim().length(6, "6-digit OTP is required"),
});

export const resetPasswordSchema = z.object({
  target: z.string().trim().min(5),
  code: z.string().trim().length(6),
  newPassword: passwordPolicySchema,
});

export const mobileBookAppointmentSchema = z.object({
  branchId: z.string().min(1),
  doctorId: z.string().min(1),
  type: z
    .enum([
      "INITIAL_CONSULTATION",
      "FOLLOW_UP",
      "DENTAL_EXAMINATION",
      "CLEANING",
      "ROOT_CANAL",
      "EXTRACTION",
      "OTHER_PROCEDURE",
    ])
    .default("INITIAL_CONSULTATION"),
  scheduledStart: z.string().datetime(),
  durationMinutes: z.number().int().min(15).max(180).optional(),
  isCustomTime: z.boolean().optional(),
  reason: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const mobileRescheduleSchema = z.object({
  scheduledStart: z.string().datetime(),
  durationMinutes: z.number().int().min(15).max(180).optional(),
  reason: z.string().trim().max(300).optional(),
});

export const mobileCancelSchema = z.object({
  reason: z.string().trim().min(2, "Please provide a cancellation reason").max(300),
});

export const mobileUpdateProfileSchema = z.object({
  phone: z.string().trim().min(7).max(25).optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  address: z.string().trim().max(300).optional(),
  city: z.string().trim().max(80).optional(),
  emergencyContact: z
    .object({
      name: z.string().trim().min(1).max(100),
      relationship: z.string().trim().min(1).max(60),
      phone: z.string().trim().min(7).max(25),
    })
    .optional(),
});

export const mobilePushTokenSchema = z.object({
  expoPushToken: z.string().trim().min(10).max(255),
  platform: z.enum(["ios", "android"]),
  deviceId: z.string().trim().max(120).optional(),
});

export const mobileFeedbackSchema = z.object({
  branchId: z.string().optional(),
  appointmentId: z.string().optional(),
  doctorId: z.string().optional(),
  category: z.enum(["APPOINTMENT", "DOCTOR", "CLINIC", "SUGGESTION", "SUPPORT"]),
  rating: z.number().int().min(1).max(5).optional(),
  subject: z.string().trim().max(140).optional(),
  comment: z.string().trim().min(3, "Please enter your message").max(2000),
});

export const mobileDeleteAccountSchema = z.object({
  password: z.string().min(1, "Password is required to delete your account"),
});

export const mobileChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: passwordPolicySchema,
});

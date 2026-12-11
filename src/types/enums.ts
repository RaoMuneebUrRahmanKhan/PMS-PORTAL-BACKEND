// Domain enum types matching supabase/migrations/0001_initial_schema.sql
// Replaces @prisma/client enum imports across the application.

export type ToothNumberingSystem = "FDI" | "UNIVERSAL";
export type BranchType = "MAIN" | "CLINIC" | "SATELLITE";
export type UserStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED";
export type RoleScope = "ORGANIZATION" | "BRANCH";
export type PermissionAction =
  | "VIEW"
  | "CREATE"
  | "EDIT"
  | "DELETE"
  | "EXPORT"
  | "MANAGE";

export type Gender = "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_SAY";
export type PatientStatus = "ACTIVE" | "INACTIVE";
export type DocumentCategory =
  | "XRAY"
  | "LAB_REPORT"
  | "CONSENT_FORM"
  | "PRESCRIPTION"
  | "ID_PROOF"
  | "CLINICAL_PHOTO"
  | "OTHER";

export type DoctorStatus = "ACTIVE" | "INACTIVE" | "ON_LEAVE";
export type LeaveType = "ANNUAL" | "SICK" | "CONFERENCE" | "EMERGENCY" | "OTHER";
export type LeaveStatus = "APPROVED" | "PENDING" | "CANCELLED";

export type AppointmentTypeCode =
  | "INITIAL_CONSULTATION"
  | "FOLLOW_UP"
  | "DENTAL_EXAMINATION"
  | "CLEANING"
  | "ROOT_CANAL"
  | "EXTRACTION"
  | "OTHER_PROCEDURE";

export type AppointmentStatus =
  | "SCHEDULED"
  | "CONFIRMED"
  | "CHECKED_IN"
  | "IN_CONSULTATION"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW";

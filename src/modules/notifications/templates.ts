export type NotificationChannel = "WHATSAPP" | "SMS" | "EMAIL";

export interface AppointmentTemplateVars {
  patientName: string;
  doctorName: string;
  branchName: string;
  appointmentCode: string;
  appointmentDate: string;
  appointmentTime: string;
}

export const DEFAULT_NOTIFICATION_TEMPLATES: Record<
  "APPOINTMENT_CONFIRMATION" | "APPOINTMENT_REMINDER_24H" | "FOLLOW_UP",
  string
> = {
  APPOINTMENT_CONFIRMATION:
    "Dear {{patientName}}, your appointment ({{appointmentCode}}) with {{doctorName}} at DaVinci Dental {{branchName}} is confirmed for {{appointmentDate}} at {{appointmentTime}}.",
  APPOINTMENT_REMINDER_24H:
    "Reminder: Dear {{patientName}}, you have a dental appointment ({{appointmentCode}}) with {{doctorName}} tomorrow ({{appointmentDate}}) at {{appointmentTime}} at {{branchName}}.",
  FOLLOW_UP:
    "Thank you for visiting DaVinci Dental {{branchName}}, {{patientName}}. Please reach out if you have any post-visit questions for {{doctorName}}.",
};

export function renderNotificationTemplate(
  template: string,
  vars: AppointmentTemplateVars
): string {
  return template
    .replace(/\{\{patientName\}\}/g, vars.patientName)
    .replace(/\{\{doctorName\}\}/g, vars.doctorName)
    .replace(/\{\{branchName\}\}/g, vars.branchName)
    .replace(/\{\{appointmentCode\}\}/g, vars.appointmentCode)
    .replace(/\{\{appointmentDate\}\}/g, vars.appointmentDate)
    .replace(/\{\{appointmentTime\}\}/g, vars.appointmentTime);
}

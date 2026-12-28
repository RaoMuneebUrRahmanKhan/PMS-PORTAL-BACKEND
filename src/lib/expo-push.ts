import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const EXPO_PUSH_ENDPOINT = "https://exp.host/--/api/v2/push/send";

export interface PatientPushPayload {
  organizationId: string;
  patientId: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/**
 * Persists an in-app notification in `patient_notifications` and dispatches
 * push notifications via Expo Push API to all active tokens for the patient.
 * Automatically disables tokens returning `DeviceNotRegistered`.
 */
export async function sendPatientNotification(
  payload: PatientPushPayload
): Promise<{ inAppSaved: boolean; pushSent: number }> {
  const supabase = createSupabaseAdminClient();

  const { error: insertErr } = await supabase
    .from("patient_notifications")
    .insert({
      id: crypto.randomUUID(),
      organization_id: payload.organizationId,
      patient_id: payload.patientId,
      type: payload.type,
      title: payload.title,
      body: payload.body,
      data: payload.data ?? null,
    });

  const { data: tokens } = await supabase
    .from("patient_push_tokens")
    .select("id, expo_push_token")
    .eq("patient_id", payload.patientId)
    .eq("is_active", true);

  if (!tokens || tokens.length === 0) {
    return { inAppSaved: !insertErr, pushSent: 0 };
  }

  const messages = tokens.map((t) => ({
    to: t.expo_push_token,
    sound: "default",
    title: payload.title,
    body: payload.body,
    data: { type: payload.type, ...(payload.data ?? {}) },
  }));

  let pushSent = 0;
  try {
    const res = await fetch(EXPO_PUSH_ENDPOINT, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(messages),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        data?: { status?: string; details?: { error?: string } }[];
      };
      const tickets = json.data ?? [];
      const invalidIds: string[] = [];

      tickets.forEach((ticket, idx) => {
        if (ticket.status === "ok") {
          pushSent += 1;
        } else if (ticket.details?.error === "DeviceNotRegistered") {
          invalidIds.push(tokens[idx].id);
        }
      });

      if (invalidIds.length > 0) {
        await supabase
          .from("patient_push_tokens")
          .update({ is_active: false, updated_at: new Date().toISOString() })
          .in("id", invalidIds);
      }
    }
  } catch {
    // Non-fatal: in-app notification is already stored in Postgres
  }

  return { inAppSaved: !insertErr, pushSent };
}

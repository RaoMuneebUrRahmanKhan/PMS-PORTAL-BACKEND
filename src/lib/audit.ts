import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | { [key: string]: JsonValue | undefined }
  | JsonValue[];

export interface AuditEntryInput {
  organizationId: string;
  branchId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  previousValues?: Record<string, unknown> | JsonValue | null;
  newValues?: Record<string, unknown> | JsonValue | null;
  metadata?: Record<string, unknown> | JsonValue | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export function extractRequestMeta(headers?: Headers | null): RequestMeta {
  if (!headers) return { ipAddress: null, userAgent: null };
  const forwarded = headers.get("x-forwarded-for");
  const realIp = headers.get("x-real-ip");
  const ipAddress = forwarded
    ? forwarded.split(",")[0]?.trim() || null
    : realIp || null;
  const userAgent = headers.get("user-agent")?.slice(0, 500) || null;
  return { ipAddress, userAgent };
}

export async function recordAuditLog(entry: AuditEntryInput) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .insert({
      id: crypto.randomUUID(),
      organization_id: entry.organizationId,
      branch_id: entry.branchId ?? null,
      actor_user_id: entry.actorUserId ?? null,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      summary: entry.summary,
      previous_values: entry.previousValues ?? null,
      new_values: entry.newValues ?? null,
      metadata: entry.metadata ?? null,
      ip_address: entry.ipAddress ?? null,
      user_agent: entry.userAgent ?? null,
    })
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to write audit log: ${error.message}`);
  }
  return data;
}

export async function nextSequenceCode(
  organizationId: string,
  key: string,
  fallbackPrefix: string,
  padding = 4
): Promise<string> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc("next_sequence_code", {
    p_organization_id: organizationId,
    p_key: key,
    p_fallback_prefix: fallbackPrefix,
    p_padding: padding,
  });

  if (error || typeof data !== "string") {
    throw new Error(
      `Failed to generate sequence code (${key}): ${error?.message ?? "Unknown error"}`
    );
  }
  return data;
}

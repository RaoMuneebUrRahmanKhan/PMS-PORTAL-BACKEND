import crypto from "node:crypto";
import { ValidationError } from "@/lib/errors";
import { createSupabaseAdminClient } from "./server";

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export function validateUploadFile(file: {
  name: string;
  type: string;
  size: number;
}) {
  if (!file.size || file.size <= 0) {
    throw new ValidationError("Uploaded file is empty.");
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new ValidationError("File size must not exceed 10 MB.");
  }
  const ext = ALLOWED_MIME_TYPES[file.type];
  if (!ext) {
    throw new ValidationError(
      "Unsupported file type. Allowed formats: PDF, JPEG, PNG, and WebP."
    );
  }
  return { ext };
}


const BUCKET_NAME =
  process.env.SUPABASE_PATIENT_DOCS_BUCKET || "patient-documents";

export async function uploadPatientDocumentToSupabase(params: {
  organizationId: string;
  patientId: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{ storedKey: string; sanitizedName: string }> {
  const { ext } = validateUploadFile({
    name: params.originalName,
    type: params.mimeType,
    size: params.buffer.byteLength,
  });

  const sanitizedName = params.originalName
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 120);

  const fileId = crypto.randomUUID();
  const storedKey = `${params.organizationId}/${params.patientId}/${fileId}${ext}`;

  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(storedKey, params.buffer, {
      contentType: params.mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }

  return { storedKey, sanitizedName };
}

export async function createPatientDocumentSignedUrl(
  storedKey: string,
  downloadFileName: string,
  expiresInSeconds = 120
): Promise<string> {
  const safeName = downloadFileName.replace(/["\r\n\\]/g, "_");
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.storage
    .from(BUCKET_NAME)
    .createSignedUrl(storedKey, expiresInSeconds, {
      download: safeName,
    });

  if (error || !data?.signedUrl) {
    throw new Error(
      `Failed to generate signed URL: ${error?.message ?? "Unknown error"}`
    );
  }

  return data.signedUrl;
}

export async function deletePatientDocumentFromSupabase(
  storedKey: string
): Promise<void> {
  const supabase = createSupabaseAdminClient();
  await supabase.storage.from(BUCKET_NAME).remove([storedKey]);
}

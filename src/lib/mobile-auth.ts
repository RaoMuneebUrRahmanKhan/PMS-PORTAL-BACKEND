import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";

const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 hour
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface PatientAuthContext {
  patientAccountId: string;
  patientId: string;
  organizationId: string;
  sessionId: string;
  email: string | null;
  phone: string;
}

interface JwtPayload {
  sub: string;
  pid: string;
  org: string;
  sid: string;
  typ: "patient_access";
  iat: number;
  exp: number;
}

function getJwtSecret(): string {
  const secret = process.env.MOBILE_JWT_SECRET || process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    if (process.env.NODE_ENV === "test") {
      return "test-only-mobile-jwt-secret-min-32-chars";
    }
    throw new Error(
      "Missing MOBILE_JWT_SECRET or AUTH_SECRET (minimum 16 characters)."
    );
  }
  return secret;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64");
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString("base64url");
}

export function signPatientAccessToken(params: {
  patientAccountId: string;
  patientId: string;
  organizationId: string;
  sessionId: string;
}): { token: string; expiresIn: number } {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadObj: JwtPayload = {
    sub: params.patientAccountId,
    pid: params.patientId,
    org: params.organizationId,
    sid: params.sessionId,
    typ: "patient_access",
    iat: now,
    exp: now + ACCESS_TOKEN_TTL_SECONDS,
  };
  const payload = base64UrlEncode(JSON.stringify(payloadObj));
  const data = `${header}.${payload}`;
  const sig = base64UrlEncode(
    crypto.createHmac("sha256", getJwtSecret()).update(data).digest()
  );
  return {
    token: `${data}.${sig}`,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  };
}

export function verifyPatientAccessToken(token: string): JwtPayload {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new UnauthorizedError("Malformed authentication token.");
  }

  const [header, payload, signature] = parts;
  const data = `${header}.${payload}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac("sha256", getJwtSecret()).update(data).digest()
  );

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    throw new UnauthorizedError("Invalid authentication token signature.");
  }

  let parsed: JwtPayload;
  try {
    parsed = JSON.parse(base64UrlDecode(payload).toString("utf8")) as JwtPayload;
  } catch {
    throw new UnauthorizedError("Invalid authentication token payload.");
  }

  if (parsed.typ !== "patient_access" || !parsed.sub || !parsed.pid || !parsed.sid) {
    throw new UnauthorizedError("Invalid patient token claims.");
  }

  const now = Math.floor(Date.now() / 1000);
  if (parsed.exp <= now) {
    throw new UnauthorizedError("Authentication token has expired.");
  }

  return parsed;
}

export async function requirePatientAuth(
  request: Request
): Promise<PatientAuthContext> {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    throw new UnauthorizedError("Missing Bearer authentication token.");
  }

  const token = authHeader.slice(7).trim();
  const claims = verifyPatientAccessToken(token);

  const supabase = createSupabaseAdminClient();
  const { data: session } = await supabase
    .from("patient_sessions")
    .select(
      `
      id,
      expires_at,
      revoked_at,
      account:patient_accounts (
        id,
        organization_id,
        patient_id,
        email,
        phone,
        status
      )
    `
    )
    .eq("id", claims.sid)
    .eq("patient_account_id", claims.sub)
    .maybeSingle();

  if (!session || session.revoked_at) {
    throw new UnauthorizedError("Session has expired or been revoked.");
  }

  if (new Date(session.expires_at).getTime() <= Date.now()) {
    throw new UnauthorizedError("Session has expired. Please sign in again.");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const account = session.account as any;
  if (!account || account.status !== "ACTIVE") {
    throw new ForbiddenError("Patient account is inactive or suspended.");
  }

  // Touch last_active_at asynchronously
  supabase
    .from("patient_sessions")
    .update({ last_active_at: new Date().toISOString() })
    .eq("id", session.id)
    .then(() => {});

  return {
    patientAccountId: account.id,
    patientId: account.patient_id,
    organizationId: account.organization_id,
    sessionId: session.id,
    email: account.email ?? null,
    phone: account.phone,
  };
}

import { describe, expect, it } from "vitest";
import {
  hashToken,
  signPatientAccessToken,
  verifyPatientAccessToken,
} from "@/lib/mobile-auth";
import {
  mobileBookAppointmentSchema,
  patientRegisterSchema,
} from "@/modules/mobile-portal/schemas";

describe("mobile-auth JWT & tokens", () => {
  it("signs and verifies a valid patient access token", () => {
    const { token, expiresIn } = signPatientAccessToken({
      patientAccountId: "acct-1",
      patientId: "pat-1",
      organizationId: "org-1",
      sessionId: "sess-1",
    });

    expect(expiresIn).toBe(3600);
    const decoded = verifyPatientAccessToken(token);
    expect(decoded.sub).toBe("acct-1");
    expect(decoded.pid).toBe("pat-1");
    expect(decoded.org).toBe("org-1");
    expect(decoded.sid).toBe("sess-1");
    expect(decoded.typ).toBe("patient_access");
  });

  it("rejects tampered tokens", () => {
    const { token } = signPatientAccessToken({
      patientAccountId: "acct-1",
      patientId: "pat-1",
      organizationId: "org-1",
      sessionId: "sess-1",
    });
    const tampered = `${token.slice(0, -4)}XXXX`;
    expect(() => verifyPatientAccessToken(tampered)).toThrow();
  });

  it("produces deterministic sha256 token hashes", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).not.toBe(hashToken("abcd"));
  });
});

describe("mobile-portal schemas", () => {
  it("validates patient registration payload", () => {
    const parsed = patientRegisterSchema.safeParse({
      firstName: "Ali",
      lastName: "Khan",
      dateOfBirth: "1995-04-12",
      gender: "MALE",
      phone: "+923001234567",
      email: "ali@example.com",
      branchId: "branch_gulberg_hq",
      password: "Password123!",
    });
    expect(parsed.success).toBe(true);
  });

  it("validates mobile appointment booking payload", () => {
    const parsed = mobileBookAppointmentSchema.safeParse({
      branchId: "branch_gulberg_hq",
      doctorId: "doc-1",
      type: "INITIAL_CONSULTATION",
      scheduledStart: "2026-12-20T10:00:00.000Z",
    });
    expect(parsed.success).toBe(true);
  });
});

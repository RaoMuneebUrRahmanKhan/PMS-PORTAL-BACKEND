# DaVinci Dental PMS — Red-Team Audit & Supabase Migration Plan

> **Scope Audited:** Phase 1 & Phase 2 codebase in `PMS-portal` (`src/lib/`, `src/app/api/`, `src/modules/`, `prisma/schema.prisma`).  
> **Goal:** Identify security, architectural, and operational risks before scaling to Phases 3–7 and migrating from local Prisma/PostgreSQL to **Supabase**.

---

## Part 1 — Red-Team Code & Security Audit

### Overall Verdict
The intern's foundation is **surprisingly strong** for a Phase 1–2 build:
- Server-side RBAC + branch-scoping (`requirePermission`, `assertBranchAccess`, `resolveScopedBranchIds`) is consistently applied across API routes and Server Components.
- Database-backed sessions (`UserSession`) support instant revocation despite JWT cookies.
- Concurrent appointment booking uses PostgreSQL transaction advisory locks (`pg_advisory_xact_lock`) to prevent double-booking race conditions.
- Audit logging (`AuditLog`) captures before/after diffs, IP, User-Agent, and `ACCESS_DENIED` attempts.

However, there are **concrete security, deployment, and architectural gaps** that must be fixed—especially when moving to Supabase / production hosting.

---

### Findings by Severity

#### HIGH — Must Fix Before Production / Cloud Deployment

1. **Local Disk File Storage (`.private-storage`) Breaks in Serverless / Multi-Instance Deployments**
   - **Where:** `src/lib/storage.ts` (`savePrivatePatientDocument`, `readPrivateFile`)
   - **Risk:** Patient X-rays, lab reports, and consent forms are written to `process.cwd()/.private-storage`. On Vercel, containers, or ephemeral cloud hosts, files are lost on redeploy or invisible across instances.
   - **Fix (Supabase):** Migrate `PatientDocument` storage to a **private Supabase Storage bucket** (`patient-documents`) and serve downloads via short-lived **signed URLs** (`createSignedUrl`) after `assertBranchAccess()` passes.

2. **Missing Rate Limiting on Auth & Public Endpoints**
   - **Where:** `src/lib/auth.ts` (`Credentials` authorize), `src/app/api/auth/forgot-password/route.ts`
   - **Risk:** Although `LoginHistory` logs failed attempts, there is **no lockout or rate limiting** against brute-force password guessing or `PASSWORD_RESET_REQUESTED` audit log flooding.
   - **Fix:** Add rate limiting (e.g., per-IP / per-email sliding window or Supabase Auth built-in rate limits + account lockout after N failed attempts).

3. **`Content-Disposition` Header Injection / Filename Sanitization on Document Download**
   - **Where:** `src/app/api/patients/[id]/documents/[docId]/route.ts` (`filename="${doc.fileName}"`)
   - **Risk:** `sanitizedName` is returned by `savePrivatePatientDocument()`, but `uploadPatientDocument` should ensure quotes/newlines cannot appear in `doc.fileName` stored in DB and interpolated into `Content-Disposition`.
   - **Fix:** Sanitize `filename` in the response header (`replace(/["\r\n]/g, "_")`) or serve via Supabase Storage signed URLs with `download` option.

4. **Trusting `x-forwarded-for` Without Proxy Validation**
   - **Where:** `src/lib/auth.ts`, `src/lib/audit.ts` (`extractRequestMeta`)
   - **Risk:** Clients can spoof `X-Forwarded-For` to falsify audit log / login history IPs unless the reverse proxy overwrites/strips untrusted headers.

#### MEDIUM — Important Hardening & Design Gaps

5. **Forgot-Password Is an Audit-Only Stub**
   - **Where:** `src/app/api/auth/forgot-password/route.ts`
   - **Risk:** Currently only writes `PASSWORD_RESET_REQUESTED` to `AuditLog`—no reset token, email delivery, or self-service recovery exists.
   - **Fix:** Implement token-based reset (or delegate to **Supabase Auth** `resetPasswordForEmail`).

6. **Advisory Lock Key Collision Risk / Local Timezone Assumptions in Appointments**
   - **Where:** `src/modules/appointments/service.ts` (`getDateKey`, `getTimeInMinutes`), `src/modules/appointments/slots.ts` (`buildLocalDateTime`)
   - **Risk:** Uses JS server-local `Date` methods (`getHours()`, `getDay()`, `new Date(year, month - 1, day, hours, minutes)`). If the Node server runs in `UTC` (standard in cloud/Docker) while clinics operate in `Asia/Karachi` (`UTC+5`), slot generation and schedule day-of-week checks will shift by 5 hours!
   - **Fix:** Explicitly compute dates/times in `Organization.timezone` / `Branch.timezone` (`Asia/Karachi`) using `Intl.DateTimeFormat` or `date-fns-tz` / `luxon`.

7. **Cross-Branch Patient Visibility vs. Edit Scope**
   - **Where:** `src/modules/patients/service.ts` (`getPatientById`, `updatePatient`)
   - **Observation:** `getPatientById` marks `canDownload` per document branch and `isAuthorizedBranch` per appointment, which is good, but `getPatientById` still returns full `medicalHistory`, `dentalHistory`, and `contacts` organization-wide to any user with `patients:view`. Confirm with Dr. Ayesha & Dr. Humna whether a receptionist at Branch B should see clinical notes/histories created at Branch A before Phase 3 EMR launches.

8. **`seed.ts` Uses Shared Dev Password & Static Sequence Floor**
   - **Where:** `prisma/seed.ts` (`DEMO_PASSWORD = "DaVinci@2026!"`)
   - **Risk:** Never run `prisma/seed.ts` against production without guarding `NODE_ENV !== "production"` or requiring env-provided admin credentials.

#### LOW — Code Quality & Maintainability

9. **Duplicate `normalizePhone` Helper**
   - `prisma/seed.ts` defines its own `normalizePhone()` instead of importing `normalizePhoneNumber()` from `src/modules/patients/duplicate-detection.ts`.
10. **CSV Export Formula Injection Check**
   - Ensure `exportAuditLogsCsv` (and future `/reports` CSV exports) escapes cells starting with `=`, `+`, `-`, `@` with a leading `'`.

---

## Part 2 — Shifting from Prisma to Supabase

### Important Architectural Decision: Choose Your Migration Path

There are **two ways** to "use Supabase instead of Prisma" in Next.js, and choosing the right one saves weeks of rework:

#### Option A — **Full Supabase SDK (`@supabase/supabase-js` + `@supabase/ssr`) + Supabase Postgres + Storage** *(Recommended if removing Prisma completely)*
- **Database:** Host PostgreSQL on Supabase; replace `prisma.*` queries in `src/modules/*/service.ts` with typed Supabase queries (`Database` types generated via `supabase gen types typescript`).
- **Storage:** Replace `src/lib/storage.ts` local disk writes with **Supabase Storage** (`patient-documents` private bucket + signed URLs).
- **Auth (Optional Phased Switch):**
  - *Keep Auth.js + `UserSession` initially* (or migrate to **Supabase Auth** `auth.users` linked to `public.users.auth_user_id` if you want built-in password reset, MFA, and rate limiting).
- **RBAC & Security:**
  - Keep server-side `requirePermission()` in Next.js API routes/Server Components **AND** add PostgreSQL **Row-Level Security (RLS)** policies on every table as defense-in-depth (`organization_id`, `branch_id`).
  - Use a PostgreSQL RPC function (`CREATE FUNCTION next_sequence_code(...)`) for atomic `SequenceCounter` increments and advisory-locked appointment booking (`book_appointment_atomic(...)`), since PostgREST/Supabase JS client does not support multi-statement client-side `prisma.$transaction` blocks directly.

#### Option B — **Hybrid: Supabase Postgres + Supabase Storage + Supabase Auth, keeping SQL/RPC for Complex Transactions**
- If you want to drop Prisma ORM completely, **PostgreSQL RPCs (stored procedures)** in Supabase SQL migrations are essential for:
  1. `next_sequence_code(org_id, key)`
  2. `book_appointment(...)` with `pg_advisory_xact_lock`
  3. Atomic multi-table writes (e.g. `createPatient` + `PatientBranchAccess` + `PatientContact` + `AuditLog`; later `Invoice` + `Payment` + `AuditLog`).

---

### Step-by-Step Migration Roadmap (Prisma → Supabase)

1. **Step 1 — Provision Supabase & Schema**
   - Create Supabase project and export current schema from `prisma/schema.prisma` into `supabase/migrations/0001_initial_schema.sql` (preserving all tables, enums, indexes, and foreign keys).
   - Add `supabase/migrations/0002_rpc_functions.sql` for `next_sequence_code`, `book_appointment_atomic`, and `reschedule_appointment_atomic`.
   - Enable RLS on all tables (`0003_rls_policies.sql`).

2. **Step 2 — Install Supabase Clients & Generate Types**
   - Add `@supabase/supabase-js` and `@supabase/ssr`.
   - Create `src/lib/supabase/server.ts` (service-role / cookie-aware server client) and `src/lib/supabase/client.ts`.
   - Generate `src/types/supabase.ts` via Supabase CLI (`supabase gen types typescript`).

3. **Step 3 — Replace Infrastructure Layer (`src/lib/`)**
   - Replace `src/lib/storage.ts` → Supabase Storage (`patient-documents` private bucket).
   - Replace `src/lib/audit.ts` → Supabase inserts + `next_sequence_code` RPC.
   - Replace `src/lib/permissions-core.ts` → Supabase queries for `loadAuthContextBySessionToken` (or Supabase Auth session).
   - Fix the **timezone bug** in `src/modules/appointments/slots.ts` & `service.ts` during this refactor.

4. **Step 4 — Migrate Domain Services (`src/modules/*`) One by One**
   - Order: `branches` → `staff` & `roles` → `audit` → `dashboard` → `patients` → `doctors` → `appointments`.
   - Update Vitest integration tests to run against local Supabase (`supabase start`) or test DB.

5. **Step 5 — Remove Prisma**
   - Uninstall `prisma` and `@prisma/client`, delete `src/lib/prisma.ts` and `prisma/`, and verify `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.

6. **Step 6 — Resume Feature Roadmap (Phases 3–7) Directly on Supabase**
   - Build EMR, Odontogram, Prescriptions, Notifications, Billing, Lab, Pharmacy, Inventory, and Reports natively on Supabase Postgres + Storage + Realtime/Edge Functions.

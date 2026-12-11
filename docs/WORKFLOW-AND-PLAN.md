# DaVinci Dental PMS — Master Workflow & Implementation Plan

> **Repository:** `PMS-portal` (`davinci-dental-pms`)  
> **Stack:** Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS · shadcn/ui (Radix) · **Supabase (PostgreSQL, RLS, RPCs, Storage)** · Auth.js v5 · Vitest

---

## 1. Current Baseline (Already Built in Repo)

Before building new modules, every contributor/AI agent must account for what **already exists** in `src/` and `supabase/migrations/`:

- **Supabase Database & Security (`supabase/migrations/`):**
  - `0001_initial_schema.sql`: Complete schema for Phases 1–7 (`organizations`, `branches`, `users`, `roles`, `permissions`, `patients`, `doctors`, `appointments`, `consultations`, `odontogram_entries`, `treatment_plans`, `prescriptions`, `notification_templates`, `notification_logs`, `invoices`, `invoice_items`, `payments`, `lab_orders`, `inventory_items`, `inventory_batches`).
  - `0002_rpc_functions.sql`: Atomic PostgreSQL RPCs (`next_sequence_code`, `book_appointment_atomic`, `record_invoice_payment_atomic`) with `pg_advisory_xact_lock` concurrency protection.
  - `0003_rls_policies.sql`: Row-Level Security enabled across all 37 `public` tables with `private.current_user_org_id()` and `private.user_has_branch_access()` helpers.
- **Phase 1 — Foundation & Staff/RBAC (Complete):**
  - Multi-branch `Organization` & `Branch` core with HQ protection, Auth.js database-backed sessions (`user_sessions` with revocation, `login_history`), 10-role branch-scoped RBAC (`src/lib/rbac-catalog.ts`, `src/lib/permissions.ts`), `audit_logs` with diffs, `sequence_counters` (`EMP`, `PAT`, `DOC`, `APT`, `INV`, `LAB`, `RX`), Dashboard, Staff, Roles, Settings.
- **Phase 2 — Patients, Doctors & Appointments (Complete):**
  - **Patients** (`src/modules/patients/`): Centralized org identity, `patient_branch_access`, weighted duplicate detection (`duplicate-detection.ts`), private Supabase Storage (`src/lib/supabase/storage.ts`, `src/lib/storage.ts`).
  - **Doctors** (`src/modules/doctors/`): Multi-branch consultation fees (`doctor_branches`), weekly schedules with break windows (`doctor_schedules`), leaves (`doctor_leaves`).
  - **Appointments** (`src/modules/appointments/`): Advisory-locked atomic booking via `book_appointment_atomic` RPC, dynamic slot generation (`slots.ts`), strict state machine (`status-machine.ts`).
- **Domain Helpers & Route Shells Ready for Phases 3–7:**
  - `src/modules/dental-emr/` (tooth chart + schemas), `src/modules/billing/calculations.ts`, `src/modules/notifications/templates.ts`.
  - Permission-gated route shells: `/dental-records`, `/odontogram`, `/treatments`, `/laboratory`, `/pharmacy`, `/inventory`, `/billing`, `/reports`.

---

## 2. Requirements Coverage Matrix (DaVinci 10 Core Modules + Dental Extensions)

| # | Requirement | Status | Existing Implementation | Target Phase |
| :- | :--- | :--- | :--- | :--- |
| 1 | **Patient Registration & Profiles** | **Live** | `src/modules/patients/`, `/patients`, `duplicate-detection.ts`, Supabase Storage docs | Phase 2 (Done) |
| 2 | **Appointment Management** | **Live** | `src/modules/appointments/`, `/appointments`, `book_appointment_atomic` RPC | Phase 2 (Done) |
| 3 | **Doctor Management** | **Live** | `src/modules/doctors/`, `/doctors`, schedules, leaves, multi-branch fees | Phase 2 (Done) |
| 4 | **Electronic Medical Records (EMR)** | **Schema + Shell** | `consultations`, `treatment_plans` in `0001_initial_schema.sql`; `src/modules/dental-emr/` | **Phase 3** |
| 5 | **Billing & Payments** | **Schema + Calc** | `invoices`, `payments`, `record_invoice_payment_atomic` RPC; `calculations.ts` | **Phase 5** |
| 6 | **Patient Visit History** | **Partial** | Appointments & branch access on `/patients/[id]` | **Phase 3** |
| 7 | **Prescription Management** | **Schema Ready** | `prescriptions`, `prescription_items`, `RX` sequence counter | **Phase 3** |
| 8 | **Reports & Analytics** | **Shell Ready** | `/reports`, `reports:*` RBAC, `recharts` installed | **Phase 7** |
| 9 | **Notifications & Reminders** | **Schema + Templates** | `notification_templates`, `notification_logs`, `templates.ts` | **Phase 4** |
| 10 | **Staff & User Management** | **Live** | `/staff`, `/roles`, `/branches`, `/audit-logs`, 10-role branch RBAC | Phase 1 (Done) |
| + | **Interactive Odontogram** | **Schema + Logic** | `odontogram_entries`, `tooth-chart.ts` (FDI & Universal) | **Phase 3** |
| + | **Dental Laboratory** | **Schema + Shell** | `lab_orders`, `LAB` sequence counter, `/laboratory` | **Phase 6** |
| + | **Pharmacy & Inventory** | **Schema + Shell** | `inventory_items`, `inventory_batches`, `/pharmacy`, `/inventory` | **Phase 6** |

---

## 3. The 4-Skill Development Workflow (Per Feature / Module)

Every new module or UI screen follows a strict **4-stage loop**:

```text
[1. Design System]         [2. Minimalist Build]       [3. UI Audit & Polish]     [4. Docs, Exports & Skills]
ui-ux-pro-max-skill   -->  ponytail               -->  unslop                -->  anthropics/skills
(tokens, layout,           (reuse src/lib &            (9-pass clinical UI        (PDF/DOCX/XLSX exports,
 clinical palette)          shadcn/ui, no bloat)        refinement, no slop)       custom DaVinci SKILL.md)
```

1. **Design Before Coding (`docs/skills/ui-ux-pro-max.md`)**: Lock in clinical slate/teal/emerald palette, `Inter` typography, dense table/form spacing, and `recharts` layouts.
2. **Reuse-First Implementation (`docs/skills/ponytail.md`)**: Reuse `requirePermission()`, `assertBranchAccess()`, `resolveScopedBranchIds()` (`src/lib/permissions.ts`), `recordAuditLog()`, `nextSequenceCode()` (`src/lib/audit.ts`), `createSupabaseAdminClient()` (`src/lib/supabase/server.ts`), and `src/components/ui/*`.
3. **Anti-Slop Visual Audit (`docs/skills/unslop.md`)**: Run the 9-pass clinical UI checklist before marking any page done.
4. **Document Exports & Skills (`docs/skills/anthropics-skills.md`)**: Generate printable PDFs (`RX`, `INV`, treatment estimates) and XLSX/CSV exports (`reports:export`, `billing:export`).

---

## 4. Phased Implementation Roadmap

### Phase 0 — Supabase Project & Environment Activation (Immediate Prerequisite)
**Goal:** Connect the repo to a live Supabase project so integration tests, auth, storage, and migrations run end-to-end.
1. Create a Supabase project and configure `.env` from `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_PATIENT_DOCS_BUCKET="patient-documents"`
   - `AUTH_SECRET` (32+ random bytes)
2. Apply migrations in order (`supabase/migrations/0001_initial_schema.sql`, `0002_rpc_functions.sql`, `0003_rls_policies.sql`) via `supabase db push` or Supabase SQL Editor.
3. Create private Storage bucket `patient-documents` in Supabase Storage.
4. Seed initial Organization (`DaVinci Dental Clinics`), Branches (Gulberg HQ, DHA Phase 6, Islamabad), 10 RBAC Roles & Permissions, and Super Admin account.
5. Verify all unit + integration tests pass (`npm test`).

### Phase 3 — Clinical EMR, Odontogram, Visit History & Prescriptions (Requirements #4, #6, #7)
**Goal:** Complete the doctor's chairside clinical workflow.
1. **Services & APIs (`src/modules/dental-emr/`, `src/app/api/dental-records/`, `src/app/api/odontogram/`, `src/app/api/treatments/`, `src/app/api/prescriptions/`):**
   - Consultation CRUD (`consultations`: chief complaint, vitals, clinical findings, diagnosis, linked to `appointment_id` and `patient_id`).
   - Interactive Odontogram persistence (`odontogram_entries` supporting `FDI` / `UNIVERSAL` from `organizations.tooth_numbering_system`, surface-level conditions).
   - Treatment Plans (`treatment_plans` + `treatment_plan_items` with `PKR` estimates, `PROPOSED -> ACCEPTED -> IN_PROGRESS -> COMPLETED`).
   - Digital Prescriptions (`prescriptions` + `prescription_items` using `next_sequence_code(..., 'PRESCRIPTION', 'RX', 6)`).
   - Enforce `dental_emr:*` and `treatments:*` RBAC + branch scoping + `recordAuditLog()`.
2. **UI:**
   - Unified **Patient Visit History** timeline tab on `/patients/[id]` (appointments + consultations + treatments + prescriptions + documents).
   - Interactive **Odontogram** (`/odontogram`), **Dental EMR** (`/dental-records`), **Treatment Plans** (`/treatments`), and printable PDF **Digital Prescription**.

### Phase 4 — Notifications & Reminders (Requirement #9)
**Goal:** Automated & manual appointment confirmations, reminders, and follow-ups.
1. **RBAC & Service (`src/lib/rbac-catalog.ts`, `src/modules/notifications/`):**
   - Add `notifications` (`view`, `create`, `manage`) to `rbac-catalog.ts` and seed permissions.
   - Build provider-agnostic delivery adapter (`WHATSAPP | SMS | EMAIL`) writing to `notification_logs` using `notification_templates`.
2. **Workflows:**
   - Trigger confirmation on appointment creation; schedule T-24h / T-2h reminders; trigger follow-up reminders on `COMPLETED` status.
   - Add manual "Send Reminder" action in `/appointments` and template management in `/settings`.

### Phase 5 — Billing & Payments (Requirement #5)
**Goal:** Invoices, partial payments, refunds, outstanding balances, and patient ledgers.
1. **Service & APIs (`src/modules/billing/`, `src/app/api/billing/`):**
   - Invoice creation (`invoices` + `invoice_items` using `INV` sequence counter), linked to appointments, treatment plan items, lab fees, or pharmacy items.
   - Atomic payment & refund recording via `record_invoice_payment_atomic` Supabase RPC (Cash, Card, Bank Transfer; automatic `paid_amount`, `balance_due`, and status updates).
2. **UI & Exports:**
   - `/billing` workspace, Patient Ledger tab on `/patients/[id]`, and printable PDF invoices/receipts.

### Phase 6 — Dental Laboratory, Pharmacy & Inventory (Existing Dental Modules)
**Goal:** Connect clinical orders to lab fabrication and medication/supply stock.
1. **Laboratory (`/laboratory`):** `lab_orders` (`LAB` sequence counter), shade/material, internal technician or external lab vendor, turnaround & rework tracking.
2. **Pharmacy & Inventory (`/pharmacy`, `/inventory`):** Medicine catalog linked to prescriptions, batch & expiry enforcement (`inventory_batches`), branch stock levels, and inter-branch transfers.

### Phase 7 — Reports & Analytics (Requirement #8)
**Goal:** Branch-wise and consolidated clinical, operational, and financial analytics.
1. **Module (`/reports`):**
   - Patient acquisition & retention, appointment utilization & no-show rates, doctor productivity & revenue attribution, outstanding receivables, lab turnaround, and pharmacy/inventory alerts.
   - Permission-gated CSV/XLSX and PDF executive exports (`reports:export`).

---

## 5. Verification Standard (Every Phase)

Before marking any phase or module complete:
1. `npm run typecheck` (`tsc --noEmit`) — zero errors.
2. `npm run lint` — zero errors.
3. `npm test` — all unit & integration tests pass against Supabase.
4. `npm run build` — clean production Next.js build.
5. Supabase advisors (`supabase db advisors` or MCP `get_advisors`) — zero RLS/security warnings on new migrations.

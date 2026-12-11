# DaVinci Dental PMS — 10-Module Requirements vs. Codebase Gap Analysis

This document maps the 10 core modules from the DaVinci requirements brief against what is **already implemented** in `PMS-portal` and what remains to be built.

---

## Summary Matrix

| # | Requested Module | Current Status | Existing Code / Schema | Remaining Work |
| :- | :--- | :--- | :--- | :--- |
| 1 | **Patient Registration & Profiles** | **Implemented (Phase 2)** | `Patient`, `PatientContact`, `PatientBranchAccess`, `PatientDocument`; `src/modules/patients/`, `/patients` | Minor UX enhancements if custom DaVinci fields are requested |
| 2 | **Appointment Management** | **Implemented (Phase 2)** | `Appointment`, `AppointmentType`, `AppointmentStatusHistory`; `src/modules/appointments/`, `/appointments` | Connect to Notifications (#9) & Billing (#5) |
| 3 | **Doctor Management** | **Implemented (Phase 2)** | `Doctor`, `DoctorBranch`, `DoctorSchedule`, `DoctorLeave`; `src/modules/doctors/`, `/doctors` | Add doctor performance/commission view in Reports (#8) |
| 4 | **Electronic Medical Records (EMR)** | **Shell Only (Phase 3)** | `dental_emr` & `treatments` in `rbac-catalog.ts`; `/dental-records`, `/odontogram`, `/treatments` | Schema, APIs, interactive Odontogram, consultation notes, treatment plans |
| 5 | **Billing & Payments** | **Shell Only (Phase 6)** | `INV` `SequenceCounter` in `seed.ts`; `billing` in `rbac-catalog.ts`; `/billing` | Invoice, Payment, Refund schema + APIs + PDF receipt + ledger |
| 6 | **Patient Visit History** | **Partial (Appointments only)** | `Appointment` & `PatientBranchAccess` exist on `/patients/[id]` | Unified chronological timeline combining visits, EMR notes, treatments, prescriptions, invoices |
| 7 | **Prescription Management** | **Pre-provisioned (Phase 3)** | `RX` `SequenceCounter` in `seed.ts`; `dental_emr` permissions | `Prescription` & `PrescriptionItem` models, builder UI, PDF print/export |
| 8 | **Reports & Analytics** | **Shell Only (Phase 7)** | `reports` in `rbac-catalog.ts`; `/reports`; Recharts installed | Clinical, appointment, doctor, and revenue analytics + XLSX/CSV/PDF exports |
| 9 | **Notifications & Reminders** | **Schema + Templates Ready** | `notification_templates` & `notification_logs` in `0001_initial_schema.sql`; `src/modules/notifications/templates.ts` | Add `notifications` permissions to `rbac-catalog.ts`, delivery adapters (WhatsApp/SMS/Email), API routes & scheduler |
| 10 | **Staff & User Management** | **Implemented (Phase 1)** | `User`, `Role`, `Permission`, `UserRole`, `UserBranch`, `UserSession`, `LoginHistory`; `/staff`, `/roles`, `/branches`, `/audit-logs` | Complete |

---

## Beyond the 10 Basics — Dental-Specific Modules Already Planned in Repo

Your existing `rbac-catalog.ts` and `nav-config.ts` already anticipate three specialized dental clinic modules:
1. **Interactive Odontogram (`/odontogram`)**: Tooth-by-tooth charting supporting both `FDI` and `UNIVERSAL` numbering (already configurable in `Organization.toothNumberingSystem`).
2. **Dental Laboratory (`/laboratory`)**: Internal/external lab orders (`LAB` sequence counter already seeded) for crowns, bridges, aligners, shades, and delivery tracking.
3. **Pharmacy & Inventory (`/pharmacy`, `/inventory`)**: Medicine catalog, batch expiry, branch stock levels, and inter-branch transfers.

---

## Clarification Questions to Send to Dr. Ayesha & Dr. Humna

Before finalizing Phase 3–7 schemas, confirm these DaVinci-specific workflows:
1. **Tooth Numbering**: Do all branches standardize on **FDI** (default in org settings) or do some dentists prefer **Universal**?
2. **Billing & Treatment Plans**: Should invoices be generated per completed appointment, per treatment plan milestone, or support **installment/orthodontic payment plans**?
3. **Notifications Channel**: Which channel is primary for patients in Lahore & Islamabad — **WhatsApp Business API**, **SMS**, or **Email**?
4. **Lab & Pharmacy Scope**: Do you run an in-house dental lab / in-house pharmacy dispensing, or outsource lab work to external labs?
5. **Doctor Payouts**: Do you need **doctor commission / revenue-share** calculation in Reports & Billing?

-- DaVinci Dental PMS — Supabase PostgreSQL Initial Schema (Phases 1–7)
-- Matches prisma/schema.prisma (Phases 1–2) and extends with Phases 3–7 clinical,
-- notification, billing, laboratory, pharmacy, and inventory tables.

-- ============================================================================
-- Enums
-- ============================================================================

create type tooth_numbering_system as enum ('FDI', 'UNIVERSAL');
create type branch_type as enum ('MAIN', 'CLINIC', 'SATELLITE');
create type user_status as enum ('ACTIVE', 'INACTIVE', 'SUSPENDED');
create type role_scope as enum ('ORGANIZATION', 'BRANCH');
create type permission_action as enum ('VIEW', 'CREATE', 'EDIT', 'DELETE', 'EXPORT', 'MANAGE');

create type gender as enum ('MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY');
create type patient_status as enum ('ACTIVE', 'INACTIVE');
create type document_category as enum (
  'XRAY',
  'LAB_REPORT',
  'CONSENT_FORM',
  'PRESCRIPTION',
  'ID_PROOF',
  'CLINICAL_PHOTO',
  'OTHER'
);
create type doctor_status as enum ('ACTIVE', 'INACTIVE', 'ON_LEAVE');
create type leave_type as enum ('ANNUAL', 'SICK', 'CONFERENCE', 'EMERGENCY', 'OTHER');
create type leave_status as enum ('APPROVED', 'PENDING', 'CANCELLED');
create type appointment_type_code as enum (
  'INITIAL_CONSULTATION',
  'FOLLOW_UP',
  'DENTAL_EXAMINATION',
  'CLEANING',
  'ROOT_CANAL',
  'EXTRACTION',
  'OTHER_PROCEDURE'
);
create type appointment_status as enum (
  'SCHEDULED',
  'CONFIRMED',
  'CHECKED_IN',
  'IN_CONSULTATION',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW'
);

-- Phase 3–7 Enums
create type tooth_condition as enum (
  'HEALTHY',
  'CARIES',
  'FILLED',
  'CROWN',
  'ROOT_CANAL',
  'EXTRACTED',
  'MISSING',
  'IMPLANT',
  'BRIDGE',
  'FRACTURED',
  'IMPACT_TOOTH'
);
create type treatment_plan_status as enum ('DRAFT', 'PROPOSED', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
create type treatment_item_status as enum ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
create type notification_channel as enum ('WHATSAPP', 'SMS', 'EMAIL');
create type notification_status as enum ('PENDING', 'SENT', 'DELIVERED', 'FAILED');
create type invoice_status as enum ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOID', 'REFUNDED');
create type payment_method as enum ('CASH', 'CARD', 'BANK_TRANSFER', 'ONLINE', 'INSURANCE');
create type lab_order_status as enum ('ORDERED', 'IN_PROGRESS', 'TRIAL_READY', 'RECEIVED', 'DELIVERED_TO_PATIENT', 'CANCELLED');

-- ============================================================================
-- Phase 1: Organization & Multi-Branch Core
-- ============================================================================

create table public.organizations (
  id text primary key,
  name text not null,
  slug text not null unique,
  code text not null unique,
  currency text not null default 'PKR',
  timezone text not null default 'Asia/Karachi',
  tooth_numbering_system tooth_numbering_system not null default 'FDI',
  phone text,
  email text,
  website text,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.branches (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  code text not null,
  name text not null,
  type branch_type not null default 'CLINIC',
  phone text,
  email text,
  address text not null,
  city text not null,
  state text,
  postal_code text,
  country text not null default 'Pakistan',
  timezone text not null default 'Asia/Karachi',
  operating_hours jsonb,
  is_headquarters boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
create index idx_branches_org_active on public.branches (organization_id, is_active);
create index idx_branches_city on public.branches (city);

-- ============================================================================
-- Phase 1: Staff Users, Sessions, Login History & RBAC
-- ============================================================================

create table public.users (
  id text primary key,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  organization_id text not null references public.organizations(id) on delete restrict,
  employee_code text not null,
  email text not null unique,
  password_hash text not null,
  first_name text not null,
  last_name text not null,
  phone text,
  job_title text,
  avatar_url text,
  status user_status not null default 'ACTIVE',
  all_branches_access boolean not null default false,
  default_branch_id text references public.branches(id) on delete set null,
  last_login_at timestamptz,
  password_changed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_code)
);
create index idx_users_org_status on public.users (organization_id, status);

create table public.user_sessions (
  id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  token_id text not null unique,
  active_branch_id text references public.branches(id) on delete set null,
  ip_address text,
  user_agent text,
  last_active_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index idx_user_sessions_user_revoked on public.user_sessions (user_id, revoked_at);
create index idx_user_sessions_expires on public.user_sessions (expires_at);

create table public.login_history (
  id text primary key,
  organization_id text references public.organizations(id) on delete set null,
  user_id text references public.users(id) on delete set null,
  email text not null,
  success boolean not null,
  failure_reason text,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index idx_login_history_user_created on public.login_history (user_id, created_at);
create index idx_login_history_email_created on public.login_history (email, created_at);

create table public.roles (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  code text not null,
  name text not null,
  description text,
  scope role_scope not null default 'BRANCH',
  is_system boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code),
  unique (organization_id, name)
);
create index idx_roles_org_active on public.roles (organization_id, is_active);

create table public.permissions (
  id text primary key,
  module text not null,
  action permission_action not null,
  code text not null unique,
  description text not null,
  created_at timestamptz not null default now(),
  unique (module, action)
);

create table public.role_permissions (
  role_id text not null references public.roles(id) on delete cascade,
  permission_id text not null references public.permissions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_id)
);

create table public.user_roles (
  id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  role_id text not null references public.roles(id) on delete restrict,
  branch_id text references public.branches(id) on delete cascade,
  assigned_by_id text,
  created_at timestamptz not null default now()
);
create index idx_user_roles_user_branch on public.user_roles (user_id, branch_id);
create index idx_user_roles_role on public.user_roles (role_id);

create table public.user_branches (
  id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  branch_id text not null references public.branches(id) on delete restrict,
  is_primary boolean not null default false,
  is_active boolean not null default true,
  assigned_by_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, branch_id)
);
create index idx_user_branches_branch_active on public.user_branches (branch_id, is_active);

create table public.audit_logs (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text references public.branches(id) on delete set null,
  actor_user_id text references public.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  summary text not null,
  previous_values jsonb,
  new_values jsonb,
  metadata jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index idx_audit_logs_org_created on public.audit_logs (organization_id, created_at desc);
create index idx_audit_logs_branch_created on public.audit_logs (branch_id, created_at desc);
create index idx_audit_logs_entity on public.audit_logs (entity_type, entity_id);

create table public.sequence_counters (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  key text not null,
  prefix text not null,
  current_value integer not null default 0,
  padding integer not null default 4,
  updated_at timestamptz not null default now(),
  unique (organization_id, key)
);

-- ============================================================================
-- Phase 2: Patients, Doctors & Appointments
-- ============================================================================

create table public.patients (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  patient_code text not null,
  registered_branch_id text not null references public.branches(id) on delete restrict,
  first_name text not null,
  last_name text not null,
  date_of_birth timestamptz not null,
  gender gender not null,
  phone text not null,
  normalized_phone text not null,
  email text,
  address text,
  city text,
  blood_group text,
  status patient_status not null default 'ACTIVE',
  medical_history jsonb,
  dental_history jsonb,
  notes text,
  registered_at timestamptz not null default now(),
  created_by_id text references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, patient_code)
);
create index idx_patients_org_phone on public.patients (organization_id, normalized_phone);
create index idx_patients_org_name on public.patients (organization_id, last_name, first_name);
create index idx_patients_branch on public.patients (registered_branch_id);

create table public.patient_contacts (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  name text not null,
  relationship text not null,
  phone text not null,
  email text,
  is_emergency boolean not null default true,
  is_primary boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_patient_contacts_patient on public.patient_contacts (patient_id);

create table public.patient_branch_access (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  branch_id text not null references public.branches(id) on delete restrict,
  is_home_branch boolean not null default false,
  first_visit_at timestamptz not null default now(),
  last_visit_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (patient_id, branch_id)
);
create index idx_patient_branch_access_branch on public.patient_branch_access (branch_id, last_visit_at desc);

create table public.patient_documents (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  patient_id text not null references public.patients(id) on delete cascade,
  branch_id text not null references public.branches(id) on delete restrict,
  uploaded_by_id text references public.users(id) on delete set null,
  title text not null,
  category document_category not null default 'OTHER',
  file_name text not null,
  stored_key text not null unique,
  mime_type text not null,
  file_size_bytes integer not null,
  notes text,
  created_at timestamptz not null default now()
);
create index idx_patient_documents_patient on public.patient_documents (patient_id, created_at desc);
create index idx_patient_documents_branch on public.patient_documents (branch_id, created_at desc);

create table public.doctors (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  user_id text unique references public.users(id) on delete set null,
  doctor_code text not null,
  first_name text not null,
  last_name text not null,
  email text not null,
  phone text not null,
  qualifications text not null,
  specialization text not null,
  license_number text,
  experience_years integer,
  default_consultation_fee integer not null default 2500,
  bio text,
  status doctor_status not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, doctor_code),
  unique (organization_id, email)
);
create index idx_doctors_org_status on public.doctors (organization_id, status);

create table public.doctor_branches (
  id text primary key,
  doctor_id text not null references public.doctors(id) on delete cascade,
  branch_id text not null references public.branches(id) on delete restrict,
  consultation_fee integer not null,
  slot_duration_minutes integer not null default 30,
  is_primary boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (doctor_id, branch_id)
);
create index idx_doctor_branches_branch_active on public.doctor_branches (branch_id, is_active);

create table public.doctor_schedules (
  id text primary key,
  doctor_id text not null references public.doctors(id) on delete cascade,
  branch_id text not null references public.branches(id) on delete cascade,
  day_of_week integer not null,
  is_working boolean not null default true,
  start_time text not null,
  end_time text not null,
  break_start_time text,
  break_end_time text,
  slot_duration_minutes integer not null default 30,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (doctor_id, branch_id, day_of_week)
);

create table public.doctor_leaves (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  doctor_id text not null references public.doctors(id) on delete cascade,
  branch_id text references public.branches(id) on delete set null,
  start_date timestamptz not null,
  end_date timestamptz not null,
  leave_type leave_type not null default 'ANNUAL',
  status leave_status not null default 'APPROVED',
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_doctor_leaves_doctor_dates on public.doctor_leaves (doctor_id, start_date, end_date);

create table public.appointment_types (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  code appointment_type_code not null,
  name text not null,
  default_duration_minutes integer not null default 30,
  color_hex text not null default '#0d9488',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.appointments (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  appointment_code text not null,
  branch_id text not null references public.branches(id) on delete restrict,
  patient_id text not null references public.patients(id) on delete restrict,
  doctor_id text not null references public.doctors(id) on delete restrict,
  appointment_type_id text references public.appointment_types(id) on delete set null,
  type appointment_type_code not null default 'INITIAL_CONSULTATION',
  status appointment_status not null default 'SCHEDULED',
  is_walk_in boolean not null default false,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  duration_minutes integer not null,
  reason text,
  notes text,
  cancellation_reason text,
  cancelled_at timestamptz,
  cancelled_by_id text references public.users(id) on delete set null,
  checked_in_at timestamptz,
  completed_at timestamptz,
  created_by_id text references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, appointment_code)
);
create index idx_appointments_branch_start on public.appointments (branch_id, scheduled_start);
create index idx_appointments_doctor_range on public.appointments (doctor_id, scheduled_start, scheduled_end);
create index idx_appointments_patient_start on public.appointments (patient_id, scheduled_start);

create table public.appointment_status_history (
  id text primary key,
  appointment_id text not null references public.appointments(id) on delete cascade,
  from_status appointment_status,
  to_status appointment_status not null,
  reason text,
  changed_by_id text references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index idx_appointment_status_history_apt on public.appointment_status_history (appointment_id, created_at);

-- ============================================================================
-- Phase 3: Dental EMR, Odontogram, Treatment Plans & Prescriptions
-- ============================================================================

create table public.consultations (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text not null references public.branches(id) on delete restrict,
  patient_id text not null references public.patients(id) on delete cascade,
  doctor_id text not null references public.doctors(id) on delete restrict,
  appointment_id text references public.appointments(id) on delete set null,
  chief_complaint text not null,
  clinical_findings text,
  diagnosis text,
  vitals jsonb,
  procedures_performed jsonb,
  follow_up_notes text,
  next_visit_date timestamptz,
  created_by_id text references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_consultations_patient on public.consultations (patient_id, created_at desc);
create index idx_consultations_branch on public.consultations (branch_id, created_at desc);

create table public.odontogram_entries (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text not null references public.branches(id) on delete restrict,
  patient_id text not null references public.patients(id) on delete cascade,
  doctor_id text references public.doctors(id) on delete set null,
  tooth_number text not null,
  surface text,
  condition tooth_condition not null default 'HEALTHY',
  notes text,
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_odontogram_patient_tooth on public.odontogram_entries (patient_id, tooth_number);

create table public.treatment_plans (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text not null references public.branches(id) on delete restrict,
  patient_id text not null references public.patients(id) on delete cascade,
  doctor_id text not null references public.doctors(id) on delete restrict,
  title text not null,
  status treatment_plan_status not null default 'DRAFT',
  estimated_total integer not null default 0,
  notes text,
  created_by_id text references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_treatment_plans_patient on public.treatment_plans (patient_id, created_at desc);

create table public.treatment_plan_items (
  id text primary key,
  treatment_plan_id text not null references public.treatment_plans(id) on delete cascade,
  procedure_name text not null,
  tooth_number text,
  surface text,
  estimated_fee integer not null default 0,
  discount integer not null default 0,
  status treatment_item_status not null default 'PLANNED',
  appointment_id text references public.appointments(id) on delete set null,
  completed_at timestamptz,
  notes text
);
create index idx_treatment_plan_items_plan on public.treatment_plan_items (treatment_plan_id);

create table public.prescriptions (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text not null references public.branches(id) on delete restrict,
  prescription_code text not null,
  patient_id text not null references public.patients(id) on delete cascade,
  doctor_id text not null references public.doctors(id) on delete restrict,
  consultation_id text references public.consultations(id) on delete set null,
  diagnosis text,
  notes text,
  issued_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (organization_id, prescription_code)
);
create index idx_prescriptions_patient on public.prescriptions (patient_id, issued_at desc);

create table public.prescription_items (
  id text primary key,
  prescription_id text not null references public.prescriptions(id) on delete cascade,
  medication_name text not null,
  dosage text not null,
  frequency text not null,
  duration text not null,
  route text default 'Oral',
  instructions text
);
create index idx_prescription_items_rx on public.prescription_items (prescription_id);

-- ============================================================================
-- Phase 4: Notifications & Reminders
-- ============================================================================

create table public.notification_templates (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  code text not null,
  name text not null,
  channel notification_channel not null,
  subject text,
  body text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code, channel)
);

create table public.notification_logs (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text not null references public.branches(id) on delete restrict,
  patient_id text references public.patients(id) on delete set null,
  appointment_id text references public.appointments(id) on delete set null,
  channel notification_channel not null,
  recipient text not null,
  message text not null,
  status notification_status not null default 'PENDING',
  provider_message_id text,
  error_message text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index idx_notification_logs_branch on public.notification_logs (branch_id, created_at desc);

-- ============================================================================
-- Phase 5: Billing & Payments
-- ============================================================================

create table public.invoices (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text not null references public.branches(id) on delete restrict,
  invoice_code text not null,
  patient_id text not null references public.patients(id) on delete restrict,
  appointment_id text references public.appointments(id) on delete set null,
  treatment_plan_id text references public.treatment_plans(id) on delete set null,
  subtotal integer not null default 0,
  discount integer not null default 0,
  tax integer not null default 0,
  total integer not null default 0,
  paid_amount integer not null default 0,
  balance_due integer not null default 0,
  status invoice_status not null default 'ISSUED',
  due_date timestamptz,
  notes text,
  created_by_id text references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, invoice_code)
);
create index idx_invoices_branch_status on public.invoices (branch_id, status, created_at desc);
create index idx_invoices_patient on public.invoices (patient_id, created_at desc);

create table public.invoice_items (
  id text primary key,
  invoice_id text not null references public.invoices(id) on delete cascade,
  description text not null,
  tooth_number text,
  quantity integer not null default 1,
  unit_price integer not null,
  discount integer not null default 0,
  line_total integer not null
);
create index idx_invoice_items_invoice on public.invoice_items (invoice_id);

create table public.payments (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text not null references public.branches(id) on delete restrict,
  invoice_id text not null references public.invoices(id) on delete restrict,
  patient_id text not null references public.patients(id) on delete restrict,
  amount integer not null,
  method payment_method not null default 'CASH',
  reference_number text,
  is_refund boolean not null default false,
  notes text,
  received_by_id text references public.users(id) on delete set null,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index idx_payments_invoice on public.payments (invoice_id, paid_at desc);
create index idx_payments_branch on public.payments (branch_id, paid_at desc);

-- ============================================================================
-- Phase 6: Dental Laboratory, Pharmacy & Inventory
-- ============================================================================

create table public.lab_orders (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text not null references public.branches(id) on delete restrict,
  lab_order_code text not null,
  patient_id text not null references public.patients(id) on delete restrict,
  doctor_id text not null references public.doctors(id) on delete restrict,
  lab_name text not null,
  work_type text not null,
  tooth_numbers text,
  shade text,
  material text,
  status lab_order_status not null default 'ORDERED',
  cost integer not null default 0,
  due_date timestamptz,
  delivered_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, lab_order_code)
);
create index idx_lab_orders_branch_status on public.lab_orders (branch_id, status);

create table public.inventory_items (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  sku text not null,
  name text not null,
  category text not null,
  is_medication boolean not null default false,
  unit text not null default 'pcs',
  reorder_level integer not null default 10,
  unit_cost integer not null default 0,
  selling_price integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, sku)
);

create table public.inventory_batches (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text not null references public.branches(id) on delete restrict,
  item_id text not null references public.inventory_items(id) on delete cascade,
  batch_number text not null,
  quantity integer not null default 0,
  expiry_date timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_inventory_batches_branch_item on public.inventory_batches (branch_id, item_id);

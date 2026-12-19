-- DaVinci Dental PMS — Patient Mobile Portal Migration (Phase 3)
-- Non-destructive extension to central Supabase PostgreSQL database.
-- Enables patient authentication, verified account linking, push tokens,
-- in-app notifications, feedback, and idempotency without altering staff workflows.

-- ============================================================================
-- 1. Patient Visibility Flags on Existing Clinical Tables
-- ============================================================================

alter table public.consultations
  add column if not exists patient_visible boolean not null default true;

alter table public.patient_documents
  add column if not exists patient_visible boolean not null default true;

-- ============================================================================
-- 2. Patient Accounts (1:1 Link to public.patients)
-- ============================================================================

create table if not exists public.patient_accounts (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  patient_id text not null unique references public.patients(id) on delete cascade,
  email text,
  phone text not null,
  normalized_phone text not null,
  password_hash text not null,
  is_email_verified boolean not null default false,
  is_phone_verified boolean not null default false,
  status user_status not null default 'ACTIVE',
  last_login_at timestamptz,
  password_changed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, normalized_phone)
);

create unique index if not exists idx_patient_accounts_org_email
  on public.patient_accounts (organization_id, lower(email))
  where email is not null;

create index if not exists idx_patient_accounts_patient
  on public.patient_accounts (patient_id);

-- ============================================================================
-- 3. Patient Sessions (Refresh Tokens & Device Tracking)
-- ============================================================================

create table if not exists public.patient_sessions (
  id text primary key,
  patient_account_id text not null references public.patient_accounts(id) on delete cascade,
  refresh_token_hash text not null unique,
  device_name text,
  platform text,
  ip_address text,
  user_agent text,
  last_active_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_patient_sessions_account_revoked
  on public.patient_sessions (patient_account_id, revoked_at);
create index if not exists idx_patient_sessions_expires
  on public.patient_sessions (expires_at);

-- ============================================================================
-- 4. OTP Verifications (Account Linking, Phone/Email Verify, Password Reset)
-- ============================================================================

create table if not exists public.patient_otp_verifications (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  target text not null,
  channel text not null check (channel in ('SMS', 'EMAIL', 'WHATSAPP')),
  purpose text not null check (purpose in ('REGISTER', 'LINK_ACCOUNT', 'RESET_PASSWORD', 'VERIFY_CONTACT')),
  code_hash text not null,
  patient_id text references public.patients(id) on delete cascade,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  expires_at timestamptz not null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_patient_otp_target_purpose
  on public.patient_otp_verifications (organization_id, target, purpose, created_at desc);

-- ============================================================================
-- 5. Push Notification Tokens & In-App Patient Notification Center
-- ============================================================================

create table if not exists public.patient_push_tokens (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  patient_id text not null references public.patients(id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null check (platform in ('ios', 'android')),
  device_id text,
  is_active boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_patient_push_tokens_patient_active
  on public.patient_push_tokens (patient_id, is_active);

create table if not exists public.patient_notifications (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  patient_id text not null references public.patients(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  data jsonb,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_patient_notifications_patient_created
  on public.patient_notifications (patient_id, is_read, created_at desc);

-- ============================================================================
-- 6. Patient Feedback, Ratings & Support Requests
-- ============================================================================

create table if not exists public.patient_feedback (
  id text primary key,
  organization_id text not null references public.organizations(id) on delete restrict,
  branch_id text references public.branches(id) on delete set null,
  patient_id text not null references public.patients(id) on delete cascade,
  appointment_id text references public.appointments(id) on delete set null,
  doctor_id text references public.doctors(id) on delete set null,
  category text not null check (category in ('APPOINTMENT', 'DOCTOR', 'CLINIC', 'SUGGESTION', 'SUPPORT')),
  rating integer check (rating is null or (rating >= 1 and rating <= 5)),
  subject text,
  comment text not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'REVIEWED', 'RESOLVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_patient_feedback_org_created
  on public.patient_feedback (organization_id, created_at desc);
create index if not exists idx_patient_feedback_patient
  on public.patient_feedback (patient_id, created_at desc);

-- ============================================================================
-- 7. Mobile Idempotency Keys (Appointment Booking & Payment Safety)
-- ============================================================================

create table if not exists public.mobile_idempotency_keys (
  id text primary key,
  patient_id text not null references public.patients(id) on delete cascade,
  endpoint text not null,
  idempotency_key text not null,
  response_status integer not null,
  response_body jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (patient_id, endpoint, idempotency_key)
);

create index if not exists idx_mobile_idempotency_expires
  on public.mobile_idempotency_keys (expires_at);

-- ============================================================================
-- 8. Row-Level Security (Defense in Depth)
-- ============================================================================

alter table public.patient_accounts enable row level security;
alter table public.patient_sessions enable row level security;
alter table public.patient_otp_verifications enable row level security;
alter table public.patient_push_tokens enable row level security;
alter table public.patient_notifications enable row level security;
alter table public.patient_feedback enable row level security;
alter table public.mobile_idempotency_keys enable row level security;

-- Staff with active org membership can read patient feedback & notifications via portal
create policy "patient_feedback_org_select" on public.patient_feedback
  for select to authenticated
  using (organization_id = private.current_user_org_id());

create policy "patient_notifications_org_select" on public.patient_notifications
  for select to authenticated
  using (organization_id = private.current_user_org_id());

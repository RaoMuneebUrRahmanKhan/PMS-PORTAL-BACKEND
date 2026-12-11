-- DaVinci Dental PMS — Row-Level Security (RLS) Policies
-- Defense-in-depth multi-tenant & multi-branch isolation on Supabase Postgres.
-- Follows Supabase RLS best practices:
--   - Uses `TO authenticated` (never deprecated auth.role())
--   - Wraps auth.uid() in `(select auth.uid())` for initPlan caching
--   - Includes both USING and WITH CHECK on UPDATE policies
--   - Keeps SECURITY DEFINER helper in non-exposed `private` schema with auth.uid() check

create schema if not exists private;

create or replace function private.current_user_org_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select u.organization_id
  from public.users u
  where u.auth_user_id = (select auth.uid())
    and u.status = 'ACTIVE'
  limit 1;
$$;

create or replace function private.user_has_branch_access(p_branch_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users u
    where u.auth_user_id = (select auth.uid())
      and u.status = 'ACTIVE'
      and (
        u.all_branches_access = true
        or exists (
          select 1
          from public.user_branches ub
          where ub.user_id = u.id
            and ub.branch_id = p_branch_id
            and ub.is_active = true
        )
      )
  );
$$;

-- Enable RLS on all public tables
alter table public.organizations enable row level security;
alter table public.branches enable row level security;
alter table public.users enable row level security;
alter table public.user_sessions enable row level security;
alter table public.login_history enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.user_branches enable row level security;
alter table public.audit_logs enable row level security;
alter table public.sequence_counters enable row level security;
alter table public.patients enable row level security;
alter table public.patient_contacts enable row level security;
alter table public.patient_branch_access enable row level security;
alter table public.patient_documents enable row level security;
alter table public.doctors enable row level security;
alter table public.doctor_branches enable row level security;
alter table public.doctor_schedules enable row level security;
alter table public.doctor_leaves enable row level security;
alter table public.appointment_types enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_status_history enable row level security;
alter table public.consultations enable row level security;
alter table public.odontogram_entries enable row level security;
alter table public.treatment_plans enable row level security;
alter table public.treatment_plan_items enable row level security;
alter table public.prescriptions enable row level security;
alter table public.prescription_items enable row level security;
alter table public.notification_templates enable row level security;
alter table public.notification_logs enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments enable row level security;
alter table public.lab_orders enable row level security;
alter table public.inventory_items enable row level security;
alter table public.inventory_batches enable row level security;

-- Organization-scoped read policies
create policy "org_select" on public.organizations
  for select to authenticated
  using (id = private.current_user_org_id());

create policy "branches_select" on public.branches
  for select to authenticated
  using (organization_id = private.current_user_org_id());

create policy "permissions_select" on public.permissions
  for select to authenticated
  using (true);

create policy "patients_org_select" on public.patients
  for select to authenticated
  using (organization_id = private.current_user_org_id());

create policy "patients_branch_insert" on public.patients
  for insert to authenticated
  with check (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(registered_branch_id)
  );

create policy "patients_org_update" on public.patients
  for update to authenticated
  using (organization_id = private.current_user_org_id())
  with check (organization_id = private.current_user_org_id());

-- Branch-scoped clinical & operational policies
create policy "appointments_branch_select" on public.appointments
  for select to authenticated
  using (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

create policy "appointments_branch_insert" on public.appointments
  for insert to authenticated
  with check (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

create policy "appointments_branch_update" on public.appointments
  for update to authenticated
  using (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  )
  with check (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

create policy "consultations_branch_select" on public.consultations
  for select to authenticated
  using (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

create policy "consultations_branch_insert" on public.consultations
  for insert to authenticated
  with check (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

create policy "odontogram_branch_select" on public.odontogram_entries
  for select to authenticated
  using (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

create policy "prescriptions_branch_select" on public.prescriptions
  for select to authenticated
  using (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

create policy "invoices_branch_select" on public.invoices
  for select to authenticated
  using (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

create policy "payments_branch_select" on public.payments
  for select to authenticated
  using (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

create policy "lab_orders_branch_select" on public.lab_orders
  for select to authenticated
  using (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

create policy "inventory_batches_branch_select" on public.inventory_batches
  for select to authenticated
  using (
    organization_id = private.current_user_org_id()
    and private.user_has_branch_access(branch_id)
  );

-- DaVinci Dental PMS — Atomic PostgreSQL RPC Functions for Supabase
-- Replaces multi-statement Prisma $transaction blocks for sequence generation,
-- advisory-locked appointment booking, and atomic invoice payments.

create or replace function public.next_sequence_code(
  p_organization_id text,
  p_key text,
  p_fallback_prefix text,
  p_padding integer default 4
)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_prefix text;
  v_value integer;
  v_pad integer;
begin
  insert into public.sequence_counters (
    id, organization_id, key, prefix, current_value, padding, updated_at
  )
  values (
    gen_random_uuid()::text, p_organization_id, p_key, p_fallback_prefix, 1, p_padding, now()
  )
  on conflict (organization_id, key)
  do update set
    current_value = public.sequence_counters.current_value + 1,
    updated_at = now()
  returning prefix, current_value, padding
  into v_prefix, v_value, v_pad;

  return v_prefix || '-' || lpad(v_value::text, v_pad, '0');
end;
$$;

create or replace function public.book_appointment_atomic(
  p_id text,
  p_organization_id text,
  p_branch_id text,
  p_patient_id text,
  p_doctor_id text,
  p_appointment_type_id text,
  p_type appointment_type_code,
  p_is_walk_in boolean,
  p_scheduled_start timestamptz,
  p_scheduled_end timestamptz,
  p_duration_minutes integer,
  p_reason text,
  p_notes text,
  p_created_by_id text
)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_tz text;
  v_date_key text;
  v_lock_key text;
  v_conflict_code text;
  v_apt_code text;
begin
  select coalesce(timezone, 'Asia/Karachi')
  into v_tz
  from public.branches
  where id = p_branch_id and organization_id = p_organization_id;

  if not found then
    raise exception 'Branch not found for organization';
  end if;

  v_date_key := to_char(p_scheduled_start at time zone v_tz, 'YYYY-MM-DD');
  v_lock_key := 'davinci:apt:' || p_doctor_id || ':' || v_date_key;
  perform pg_advisory_xact_lock(hashtext(v_lock_key));

  -- Check doctor double-booking across all branches
  select appointment_code into v_conflict_code
  from public.appointments
  where organization_id = p_organization_id
    and doctor_id = p_doctor_id
    and status not in ('CANCELLED', 'NO_SHOW')
    and scheduled_start < p_scheduled_end
    and scheduled_end > p_scheduled_start
  limit 1;

  if v_conflict_code is not null then
    raise exception 'CONFLICT: Doctor already has overlapping appointment %', v_conflict_code;
  end if;

  -- Check patient overlap
  select appointment_code into v_conflict_code
  from public.appointments
  where organization_id = p_organization_id
    and patient_id = p_patient_id
    and status not in ('CANCELLED', 'NO_SHOW')
    and scheduled_start < p_scheduled_end
    and scheduled_end > p_scheduled_start
  limit 1;

  if v_conflict_code is not null then
    raise exception 'CONFLICT: Patient already has overlapping appointment %', v_conflict_code;
  end if;

  v_apt_code := public.next_sequence_code(p_organization_id, 'APPOINTMENT', 'APT', 6);

  insert into public.appointments (
    id, organization_id, appointment_code, branch_id, patient_id, doctor_id,
    appointment_type_id, type, status, is_walk_in, scheduled_start, scheduled_end,
    duration_minutes, reason, notes, created_by_id
  )
  values (
    p_id, p_organization_id, v_apt_code, p_branch_id, p_patient_id, p_doctor_id,
    p_appointment_type_id, p_type, 'SCHEDULED', p_is_walk_in, p_scheduled_start, p_scheduled_end,
    p_duration_minutes, p_reason, p_notes, p_created_by_id
  );

  insert into public.appointment_status_history (
    id, appointment_id, from_status, to_status, changed_by_id
  )
  values (
    gen_random_uuid()::text, p_id, null, 'SCHEDULED', p_created_by_id
  );

  return v_apt_code;
end;
$$;

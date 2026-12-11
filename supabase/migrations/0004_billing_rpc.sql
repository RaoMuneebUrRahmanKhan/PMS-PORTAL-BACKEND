-- Atomic Invoice Payment & Refund RPC for Supabase
create or replace function public.record_invoice_payment_atomic(
  p_payment_id text,
  p_organization_id text,
  p_invoice_id text,
  p_amount integer,
  p_method payment_method,
  p_reference_number text,
  p_is_refund boolean,
  p_notes text,
  p_received_by_id text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_inv record;
  v_next_paid integer;
  v_balance_due integer;
  v_status invoice_status;
begin
  if p_amount <= 0 then
    raise exception 'VALIDATION: Payment amount must be greater than zero';
  end if;

  select * into v_inv
  from public.invoices
  where id = p_invoice_id and organization_id = p_organization_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: Invoice not found';
  end if;

  if v_inv.status = 'VOID' then
    raise exception 'VALIDATION: Cannot record payment on a VOID invoice';
  end if;

  if p_is_refund then
    v_next_paid := v_inv.paid_amount - p_amount;
    if v_next_paid < 0 then
      raise exception 'VALIDATION: Refund amount exceeds total paid amount';
    end if;
  else
    v_next_paid := v_inv.paid_amount + p_amount;
    if v_next_paid > v_inv.total then
      raise exception 'VALIDATION: Payment amount exceeds remaining balance due';
    end if;
  end if;

  v_balance_due := greatest(0, v_inv.total - v_next_paid);

  if p_is_refund and v_next_paid = 0 then
    v_status := 'REFUNDED';
  elsif v_balance_due = 0 and v_inv.total > 0 then
    v_status := 'PAID';
  elsif v_next_paid > 0 then
    v_status := 'PARTIALLY_PAID';
  else
    v_status := 'ISSUED';
  end if;

  insert into public.payments (
    id, organization_id, branch_id, invoice_id, patient_id,
    amount, method, reference_number, is_refund, notes, received_by_id
  )
  values (
    p_payment_id, p_organization_id, v_inv.branch_id, p_invoice_id, v_inv.patient_id,
    p_amount, p_method, p_reference_number, p_is_refund, p_notes, p_received_by_id
  );

  update public.invoices
  set
    paid_amount = v_next_paid,
    balance_due = v_balance_due,
    status = v_status,
    updated_at = now()
  where id = p_invoice_id;

  return jsonb_build_object(
    'paymentId', p_payment_id,
    'invoiceId', p_invoice_id,
    'paidAmount', v_next_paid,
    'balanceDue', v_balance_due,
    'status', v_status
  );
end;
$$;

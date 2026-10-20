-- Bank-transfer slips (011). The table payment_proofs comes from Drizzle (previous
-- migration). This file adds what Drizzle does not own: grants, RLS, the private
-- payment-slips bucket and its read policy, and three functions.
--   * payment_slip_target: may this order (number + phone) take a slip now?
--   * submit_payment_proof: records an uploaded file, sets the flag to submitted.
--     Callable by anonymous visitors; it re-checks everything itself.
--   * review_payment_proof: owner / branch_manager approve or reject the newest slip.
-- Nobody writes payment_proofs, orders.payment_proof_status or the bucket through
-- the API directly. The upload itself is done by the server with the secret key
-- (011 plan N1), only after payment_slip_target said yes.
--
-- Refusals: role / branch -> insufficient_privilege (42501); everything else ->
-- check_violation (23514) with the message `order:<code>`. Codes added here:
-- slip_not_accepted (one code for every customer-side miss, so existence is not
-- revealed), bad_slip, bad_decision; reuses not_found, bad_transition, bad_reason.

revoke all on public.payment_proofs from anon, authenticated;
grant select on public.payment_proofs to authenticated;

create policy "payment_proofs_select_staff" on public.payment_proofs
  for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and (select private.can_read_order(o.branch_id))
  ));

-- Private bucket. No insert/update/delete policy: only the secret key writes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-slips',
  'payment-slips',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do nothing;

-- Staff who may read the order may read its slip files (folder = order id).
create policy "payment_slips_select_staff" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'payment-slips'
    and exists (
      select 1 from public.orders o
      where o.id::text = (storage.foldername(name))[1]
        and (select private.can_read_order(o.branch_id))
    )
  );

-- Digits only, so 0300-1234567 and 0300 1234567 match (011 P2).
create or replace function private.normalise_phone(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
$$;

revoke all on function private.normalise_phone(text) from public, anon;
grant execute on function private.normalise_phone(text) to authenticated;

-- 011 P1 / P2: a Pending bank-transfer order whose phone digits match and whose
-- flag is empty or rejected. Every miss gives the same refusal.
create or replace function public.payment_slip_target(p_number text, p_phone text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_digits text := private.normalise_phone(p_phone);
begin
  select o.id into v_id
  from public.orders o
  where o.number = btrim(coalesce(p_number, ''))
    and v_digits <> ''
    and private.normalise_phone(o.customer_phone) = v_digits
    and o.payment_method = 'bank_transfer'
    and o.status = 'pending'
    and (o.payment_proof_status is null or o.payment_proof_status = 'rejected');

  if v_id is null then
    raise exception 'order:slip_not_accepted' using errcode = 'check_violation';
  end if;
  return v_id;
end;
$$;

revoke all on function public.payment_slip_target(text, text) from public;
grant execute on function public.payment_slip_target(text, text) to anon, authenticated;

-- 011 P3 / P4: record an uploaded file. The file must already be in the bucket,
-- in this order's folder, with the stated size. No status-history row (the slip
-- is a flag, not a status).
create or replace function public.submit_payment_proof(
  p_number text,
  p_phone text,
  p_path text,
  p_content_type text,
  p_size bigint
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_digits text := private.normalise_phone(p_phone);
  v_order record;
  v_proof uuid;
begin
  -- Lock first so two uploads at the same moment cannot both pass the checks.
  select o.id, o.number, o.customer_phone, o.payment_method, o.status, o.payment_proof_status
    into v_order
  from public.orders o
  where o.number = btrim(coalesce(p_number, ''))
  for update;

  if not found
     or v_digits = ''
     or private.normalise_phone(v_order.customer_phone) <> v_digits
     or v_order.payment_method <> 'bank_transfer'
     or v_order.status <> 'pending'
     or v_order.payment_proof_status = 'submitted'
     or v_order.payment_proof_status = 'approved' then
    raise exception 'order:slip_not_accepted' using errcode = 'check_violation';
  end if;

  if p_path is null
     or p_content_type is null
     or p_size is null
     or p_content_type not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
     or p_size not between 1 and 5242880
     or left(p_path, 37) <> v_order.id::text || '/'
     or not exists (
       select 1 from storage.objects so
       where so.bucket_id = 'payment-slips'
         and so.name = p_path
         and (so.metadata->>'size')::bigint = p_size
     ) then
    raise exception 'order:bad_slip' using errcode = 'check_violation';
  end if;

  insert into public.payment_proofs (order_id, storage_path, content_type, size_bytes)
  values (v_order.id, p_path, p_content_type, p_size::integer)
  returning id into v_proof;

  update public.orders set payment_proof_status = 'submitted' where id = v_order.id;

  insert into public.audit_log (actor_id, entity, entity_id, action, old_values, new_values)
  values (
    null,
    'orders',
    v_order.id,
    'payment_proof_submit',
    jsonb_build_object('payment_proof_status', v_order.payment_proof_status),
    jsonb_build_object('number', v_order.number, 'proof_id', v_proof, 'path', p_path)
  );

  return v_proof;
end;
$$;

revoke all on function public.submit_payment_proof(text, text, text, text, bigint) from public;
grant execute on function public.submit_payment_proof(text, text, text, text, bigint) to anon, authenticated;

-- 011 P6 / P7: approve or reject the newest slip of a Pending bank-transfer order.
create or replace function public.review_payment_proof(
  p_order_id uuid,
  p_decision public.payment_proof_status,
  p_reason text default null
)
returns table (changed_order_id uuid, new_proof_status public.payment_proof_status)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role public.staff_role := private.current_staff_role();
  v_order record;
  v_proof record;
  v_reason text := nullif(btrim(coalesce(p_reason, ''), E' \t\r\n'), '');
begin
  -- Null role (inactive, no profile) is refused too: explicit test (004 trap).
  if v_role is null or v_role not in ('owner', 'branch_manager') then
    raise exception 'Not allowed to review payment slips' using errcode = 'insufficient_privilege';
  end if;

  if p_order_id is null then
    raise exception 'order:not_found' using errcode = 'check_violation';
  end if;

  select o.id, o.number, o.payment_method, o.status, o.payment_proof_status, o.branch_id
    into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found or not private.can_read_order(v_order.branch_id) then
    raise exception 'order:not_found' using errcode = 'check_violation';
  end if;

  if v_role = 'branch_manager'
     and v_order.branch_id is not null
     and not private.has_branch(v_order.branch_id) then
    raise exception 'Not allowed to review slips of this branch'
      using errcode = 'insufficient_privilege';
  end if;

  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'order:bad_decision' using errcode = 'check_violation';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'order:bad_reason' using errcode = 'check_violation';
  end if;

  -- Also the stale-page case: another reviewer has already decided.
  if v_order.payment_method <> 'bank_transfer'
     or v_order.status <> 'pending'
     or v_order.payment_proof_status is distinct from 'submitted' then
    raise exception 'order:bad_transition' using errcode = 'check_violation';
  end if;

  select p.id into v_proof
  from public.payment_proofs p
  where p.order_id = v_order.id
  order by p.created_at desc, p.id desc
  limit 1
  for update;

  if not found then
    raise exception 'order:bad_transition' using errcode = 'check_violation';
  end if;

  update public.payment_proofs
     set status = p_decision,
         review_reason = v_reason,
         reviewed_by = (select auth.uid()),
         reviewed_at = now()
   where id = v_proof.id;

  update public.orders set payment_proof_status = p_decision where id = v_order.id;

  insert into public.audit_log (actor_id, entity, entity_id, action, old_values, new_values)
  values (
    (select auth.uid()),
    'orders',
    v_order.id,
    'payment_proof_review',
    jsonb_build_object('payment_proof_status', v_order.payment_proof_status),
    jsonb_build_object(
      'number', v_order.number,
      'proof_id', v_proof.id,
      'payment_proof_status', p_decision,
      'reason', v_reason
    )
  );

  return query select v_order.id, p_decision;
end;
$$;

revoke all on function public.review_payment_proof(uuid, public.payment_proof_status, text) from public, anon;
grant execute on function public.review_payment_proof(uuid, public.payment_proof_status, text) to authenticated;

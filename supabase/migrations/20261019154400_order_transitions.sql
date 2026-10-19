-- Order state machine (010). One function moves an order between the 7 statuses
-- in one transaction: role and branch check, move check, stock movements,
-- status, history row and audit row. SECURITY DEFINER because nobody has direct
-- write rights on orders, stock_movements or audit_log, so the function checks
-- the caller's role itself. Nobody updates orders directly (grants revoked in 009).
--
-- Refusals: role / branch -> insufficient_privilege (42501); everything else ->
-- check_violation (23514) with the message `order:<code>` (the product id in
-- DETAIL for out_of_stock), which the app maps to text. Codes: not_found,
-- bad_transition, bad_reason, reason_required, bad_branch, slip_not_approved,
-- out_of_stock. Nothing is written on a refusal.
--
-- Output columns are named so they cannot clash with table columns used inside.

create or replace function public.change_order_status(
  p_order_id uuid,
  p_to public.order_status,
  p_reason text default null,
  p_branch_id uuid default null
)
returns table (changed_order_id uuid, new_status public.order_status)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role public.staff_role := private.current_staff_role();
  v_order record;
  v_reason text := nullif(btrim(coalesce(p_reason, ''), E' \t\r\n'), '');
  v_branch uuid;
  v_line record;
  v_allowed boolean;
  v_needs_manager boolean;
begin
  -- A null role (inactive user, no profile) and cashier are refused. Written
  -- with an explicit null test: a NULL comparison would skip the guard (004 trap).
  if v_role is null or v_role not in ('owner', 'branch_manager', 'online_staff') then
    raise exception 'Not allowed to change orders' using errcode = 'insufficient_privilege';
  end if;

  if p_order_id is null or p_to is null then
    raise exception 'order:bad_transition' using errcode = 'check_violation';
  end if;

  -- Lock first: a second caller waits and then sees the new status (010 P8).
  select o.id, o.number, o.status, o.fulfilment, o.payment_method,
         o.payment_proof_status, o.branch_id
    into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  -- Same answer for "missing" and "not yours to see", so existence is not revealed.
  if not found or not private.can_read_order(v_order.branch_id) then
    raise exception 'order:not_found' using errcode = 'check_violation';
  end if;

  -- 010 P1: the allowed moves (docs/domain.md). Completed and Cancelled are final.
  v_allowed := case v_order.status
    when 'pending' then p_to in ('confirmed', 'cancelled')
    when 'confirmed' then p_to in ('processing', 'cancelled')
    when 'processing' then p_to in ('ready', 'cancelled')
    when 'ready' then
      p_to = 'cancelled'
      or (p_to = 'completed' and v_order.fulfilment = 'pickup')
      or (p_to = 'dispatched' and v_order.fulfilment = 'delivery')
    when 'dispatched' then p_to in ('completed', 'cancelled')
    else false
  end;
  if not coalesce(v_allowed, false) then
    raise exception 'order:bad_transition' using errcode = 'check_violation';
  end if;

  -- 010 P2: cancelling after Confirmed is owner and branch_manager only; every
  -- other move is open to owner, branch_manager and online_staff. A manager is
  -- limited to their own branches (can_read_order already limited what they see).
  v_needs_manager := p_to = 'cancelled' and v_order.status <> 'pending';
  if v_needs_manager and v_role not in ('owner', 'branch_manager') then
    raise exception 'Only an owner or branch manager may cancel this order'
      using errcode = 'insufficient_privilege';
  end if;
  if v_role = 'branch_manager'
     and v_order.branch_id is not null
     and not private.has_branch(v_order.branch_id) then
    raise exception 'Not allowed to change orders of this branch'
      using errcode = 'insufficient_privilege';
  end if;

  -- 010 P5: reason up to 500 characters; required to cancel a Dispatched order.
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'order:bad_reason' using errcode = 'check_violation';
  end if;
  if v_order.status = 'dispatched' and p_to = 'cancelled' and v_reason is null then
    raise exception 'order:reason_required' using errcode = 'check_violation';
  end if;

  v_branch := v_order.branch_id;

  if p_to = 'confirmed' then
    -- 010 D2: pickup keeps the customer's shop; a delivery order gets its branch now.
    if v_order.fulfilment = 'pickup' then
      if p_branch_id is not null and p_branch_id is distinct from v_order.branch_id then
        raise exception 'order:bad_branch' using errcode = 'check_violation';
      end if;
    else
      if p_branch_id is null or not exists (
        select 1 from public.branches b where b.id = p_branch_id and b.is_active
      ) then
        raise exception 'order:bad_branch' using errcode = 'check_violation';
      end if;
      if v_role = 'branch_manager' and not private.has_branch(p_branch_id) then
        raise exception 'Not allowed to use this branch'
          using errcode = 'insufficient_privilege';
      end if;
      v_branch := p_branch_id;
    end if;

    -- Domain invariant 7 (D3): a bank transfer needs an approved slip. Null counts as not approved.
    if v_order.payment_method = 'bank_transfer'
       and v_order.payment_proof_status is distinct from 'approved' then
      raise exception 'order:slip_not_approved' using errcode = 'check_violation';
    end if;

    -- 010 P3: one online_order movement per line, lines in product-id order so
    -- two orders cannot deadlock. A shortage rolls everything back.
    for v_line in
      select i.product_id, i.quantity
      from public.order_items i
      where i.order_id = v_order.id
      order by i.product_id
    loop
      begin
        perform private.lock_and_check_stock(v_branch, v_line.product_id, -v_line.quantity::numeric);
      exception when check_violation then
        raise exception 'order:out_of_stock'
          using errcode = 'check_violation', detail = v_line.product_id::text;
      end;
      insert into public.stock_movements (branch_id, product_id, type, quantity, reference)
      values (v_branch, v_line.product_id, 'online_order', -v_line.quantity::numeric, v_order.number);
    end loop;
  else
    if p_branch_id is not null then
      raise exception 'order:bad_branch' using errcode = 'check_violation';
    end if;

    -- 010 P4: cancelling after Confirmed puts the stock back at the same branch.
    -- Cancelling a Pending order deducted nothing, so returns nothing.
    if p_to = 'cancelled' and v_order.status <> 'pending' then
      for v_line in
        select i.product_id, i.quantity
        from public.order_items i
        where i.order_id = v_order.id
        order by i.product_id
      loop
        insert into public.stock_movements (branch_id, product_id, type, quantity, reason, reference)
        values (v_branch, v_line.product_id, 'return', v_line.quantity::numeric, v_reason, v_order.number);
      end loop;
    end if;
  end if;

  update public.orders set status = p_to, branch_id = v_branch where id = v_order.id;

  -- 010 P6: history and audit rows in the same transaction.
  insert into public.order_status_history (order_id, from_status, to_status, reason, changed_by)
  values (v_order.id, v_order.status, p_to, v_reason, (select auth.uid()));

  insert into public.audit_log (actor_id, entity, entity_id, action, old_values, new_values)
  values (
    (select auth.uid()),
    'orders',
    v_order.id,
    'order_status_change',
    jsonb_build_object('status', v_order.status, 'branch_id', v_order.branch_id),
    jsonb_build_object(
      'number', v_order.number,
      'status', p_to,
      'branch_id', v_branch,
      'reason', v_reason
    )
  );

  return query select v_order.id, p_to;
end;
$$;

revoke all on function public.change_order_status(uuid, public.order_status, text, uuid) from public, anon;
grant execute on function public.change_order_status(uuid, public.order_status, text, uuid) to authenticated;

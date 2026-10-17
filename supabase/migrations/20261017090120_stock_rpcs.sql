-- Stock write functions (003). They are SECURITY DEFINER because nobody has
-- direct insert rights on stock_movements / audit_log, so each one checks the
-- caller's role itself: owner, or branch_manager linked to the branch.
-- Anything else raises insufficient_privilege (42501).

create or replace function private.require_stock_writer(p_branch_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.staff_role := private.current_staff_role();
begin
  if v_role = 'owner'
     or (v_role = 'branch_manager' and private.has_branch(p_branch_id)) then
    return;
  end if;
  raise exception 'Not allowed to change stock at this branch'
    using errcode = 'insufficient_privilege';
end;
$$;

-- Serialise writers per (branch, product), then refuse to go below zero
-- (003 D2). 004 (sales) and 010 (orders) reuse this.
create or replace function private.lock_and_check_stock(
  p_branch_id uuid,
  p_product_id uuid,
  p_delta numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_on_hand numeric;
begin
  perform pg_advisory_xact_lock(
    hashtextextended(p_branch_id::text || ':' || p_product_id::text, 0)
  );
  select coalesce(sum(quantity), 0) into v_on_hand
  from public.stock_movements
  where branch_id = p_branch_id and product_id = p_product_id;

  if v_on_hand + p_delta < 0 then
    raise exception 'Stock cannot go below zero (on hand %, change %)', v_on_hand, p_delta
      using errcode = 'check_violation';
  end if;
end;
$$;

-- p_lines: [{"product_id": "<uuid>", "quantity": "12.5"}, ...]
create or replace function public.record_purchase(
  p_branch_id uuid,
  p_lines jsonb,
  p_reference text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line record;
  v_count int;
  v_distinct int;
begin
  perform private.require_stock_writer(p_branch_id);

  if not exists (
    select 1 from public.branches where id = p_branch_id and is_active
  ) then
    raise exception 'Branch not found or inactive' using errcode = 'check_violation';
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) < 1 then
    raise exception 'A purchase needs at least one line' using errcode = 'check_violation';
  end if;

  select count(*), count(distinct e->>'product_id') into v_count, v_distinct
  from jsonb_array_elements(p_lines) as e;
  if v_count <> v_distinct then
    raise exception 'A product appears more than once' using errcode = 'check_violation';
  end if;

  for v_line in
    select (e->>'product_id')::uuid as product_id,
           (e->>'quantity')::numeric as quantity
    from jsonb_array_elements(p_lines) as e
  loop
    if v_line.product_id is null or v_line.quantity is null
       or v_line.quantity <= 0 or v_line.quantity <> round(v_line.quantity, 3) then
      raise exception 'Quantity must be above zero with at most 3 decimals'
        using errcode = 'check_violation';
    end if;
    if not exists (
      select 1 from public.products where id = v_line.product_id and is_active
    ) then
      raise exception 'Product not found or inactive' using errcode = 'check_violation';
    end if;

    perform private.lock_and_check_stock(p_branch_id, v_line.product_id, v_line.quantity);
    insert into public.stock_movements (branch_id, product_id, type, quantity, reference)
    values (p_branch_id, v_line.product_id, 'purchase', v_line.quantity,
            nullif(btrim(p_reference), ''));
  end loop;
end;
$$;

create or replace function public.record_adjustment(
  p_branch_id uuid,
  p_product_id uuid,
  p_quantity numeric,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_stock_writer(p_branch_id);

  if p_quantity is null or p_quantity = 0 or p_quantity <> round(p_quantity, 3) then
    raise exception 'Quantity must be non-zero with at most 3 decimals'
      using errcode = 'check_violation';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'A reason is required' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.branches where id = p_branch_id and is_active) then
    raise exception 'Branch not found or inactive' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.products where id = p_product_id and is_active) then
    raise exception 'Product not found or inactive' using errcode = 'check_violation';
  end if;

  perform private.lock_and_check_stock(p_branch_id, p_product_id, p_quantity);

  insert into public.stock_movements (branch_id, product_id, type, quantity, reason)
  values (p_branch_id, p_product_id, 'adjustment', p_quantity, btrim(p_reason));

  insert into public.audit_log (actor_id, entity, entity_id, action, new_values)
  values (
    (select auth.uid()),
    'stock_movements',
    p_product_id,
    'stock_adjustment',
    jsonb_build_object(
      'branch_id', p_branch_id,
      'product_id', p_product_id,
      'quantity', p_quantity,
      'reason', btrim(p_reason)
    )
  );
end;
$$;

revoke all on function private.require_stock_writer(uuid) from public, anon, authenticated;
revoke all on function private.lock_and_check_stock(uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public.record_purchase(uuid, jsonb, text) from public, anon;
revoke all on function public.record_adjustment(uuid, uuid, numeric, text) from public, anon;
grant execute on function public.record_purchase(uuid, jsonb, text) to authenticated;
grant execute on function public.record_adjustment(uuid, uuid, numeric, text) to authenticated;

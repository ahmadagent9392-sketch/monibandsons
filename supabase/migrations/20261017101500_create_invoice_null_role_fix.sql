-- Fix for 20261017100410_create_invoice_rpc.sql (004). The role guard was
-- "if not (role = 'owner' or ...)", which is NULL (not true) when the caller has
-- no active role, so an inactive user or one without a staff profile skipped the
-- check and could sell. The guard now rejects a null role explicitly.
-- Found by the RLS tests. Same function, same signature, so create or replace.

-- POS sale (004). One transaction: invoice, its lines, one `sale` stock movement
-- per line, and the next number for (branch, year). SECURITY DEFINER because
-- nobody has direct insert rights on these tables, so the function checks the
-- caller's role itself: owner, or branch_manager / cashier linked to the branch.
-- Anything else raises insufficient_privilege (42501); bad input raises
-- check_violation (23514). Prices and totals come from the database, never the client.
--
-- p_lines: [{"product_id": "<uuid>", "quantity": "1.5"}, ...]
-- Number: <BRANCHCODE>-<YYYY>-<NNNNNN>, per branch, reset each year (Asia/Karachi).
-- Line total = round(quantity * price): numeric round is half-up, to 1 paisa (004 D5).

create or replace function public.create_invoice(
  p_branch_id uuid,
  p_lines jsonb,
  p_discount_paisa bigint,
  p_cash_received_paisa bigint,
  p_customer_name text default null,
  p_customer_phone text default null
)
returns table (invoice_id uuid, invoice_number text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.staff_role := private.current_staff_role();
  v_code text;
  v_discount bigint := coalesce(p_discount_paisa, 0);
  v_name text := nullif(btrim(p_customer_name), '');
  v_phone text := nullif(btrim(p_customer_phone), '');
  v_line record;
  v_count int;
  v_distinct int;
  v_subtotal bigint;
  v_total bigint;
  v_year int := extract(year from (now() at time zone 'Asia/Karachi'))::int;
  v_seq int;
  v_number text;
  v_invoice_id uuid;
begin
  -- A missing role (inactive user, no profile) makes the comparisons NULL, so test it explicitly.
  if v_role is null or not (
    v_role = 'owner'
    or (v_role in ('branch_manager', 'cashier') and private.has_branch(p_branch_id))
  ) then
    raise exception 'Not allowed to sell at this branch'
      using errcode = 'insufficient_privilege';
  end if;

  -- 004 D1: only branch_manager and owner may discount.
  if v_discount <> 0 and v_role = 'cashier' then
    raise exception 'Cashiers cannot give a discount'
      using errcode = 'insufficient_privilege';
  end if;
  if v_discount < 0 then
    raise exception 'Discount cannot be negative' using errcode = 'check_violation';
  end if;

  -- 004 D7: shops only.
  select code into v_code
  from public.branches
  where id = p_branch_id and is_active and kind = 'shop';
  if v_code is null then
    raise exception 'Sales are only allowed at an active shop' using errcode = 'check_violation';
  end if;

  if length(v_name) > 100 or length(v_phone) > 30 then
    raise exception 'Customer name or phone is too long' using errcode = 'check_violation';
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) < 1 then
    raise exception 'An invoice needs at least one line' using errcode = 'check_violation';
  end if;

  select count(*), count(distinct e->>'product_id') into v_count, v_distinct
  from jsonb_array_elements(p_lines) as e;
  if v_count <> v_distinct then
    raise exception 'A product appears more than once' using errcode = 'check_violation';
  end if;

  -- Validate every line and take the stock locks in product order, so two
  -- sales touching the same products cannot deadlock each other.
  for v_line in
    select (e->>'product_id')::uuid as product_id,
           (e->>'quantity')::numeric as quantity
    from jsonb_array_elements(p_lines) as e
    order by 1
  loop
    if v_line.product_id is null or v_line.quantity is null
       or v_line.quantity <= 0 or v_line.quantity >= 1000000000
       or v_line.quantity <> round(v_line.quantity, 3) then
      raise exception 'Quantity must be above zero with at most 3 decimals'
        using errcode = 'check_violation';
    end if;
    if not exists (
      select 1 from public.products where id = v_line.product_id and is_active
    ) then
      raise exception 'Product not found or inactive' using errcode = 'check_violation';
    end if;
    perform private.lock_and_check_stock(p_branch_id, v_line.product_id, -v_line.quantity);
  end loop;

  select sum(round((e->>'quantity')::numeric * p.retail_price_paisa))::bigint
  into v_subtotal
  from jsonb_array_elements(p_lines) as e
  join public.products p on p.id = (e->>'product_id')::uuid;

  if v_discount > v_subtotal then
    raise exception 'Discount cannot be more than the subtotal' using errcode = 'check_violation';
  end if;
  v_total := v_subtotal - v_discount;
  if p_cash_received_paisa is null or p_cash_received_paisa < v_total then
    raise exception 'Cash received is less than the total' using errcode = 'check_violation';
  end if;

  -- The counter row lock serialises invoices of one branch-year; it is rolled
  -- back with everything else, so a failed sale never burns a number.
  insert into public.invoice_counters as c (branch_id, year, last_seq)
  values (p_branch_id, v_year, 1)
  on conflict (branch_id, year) do update set last_seq = c.last_seq + 1
  returning c.last_seq into v_seq;
  v_number := v_code || '-' || v_year::text || '-' || lpad(v_seq::text, 6, '0');

  insert into public.invoices (
    branch_id, number, year, seq, customer_name, customer_phone,
    subtotal_paisa, discount_paisa, total_paisa, cash_received_paisa
  )
  values (
    p_branch_id, v_number, v_year, v_seq, v_name, v_phone,
    v_subtotal, v_discount, v_total, p_cash_received_paisa
  )
  returning id into v_invoice_id;

  for v_line in
    select (e->>'product_id')::uuid as product_id,
           (e->>'quantity')::numeric as quantity,
           p.name, p.unit, p.retail_price_paisa as price
    from jsonb_array_elements(p_lines) as e
    join public.products p on p.id = (e->>'product_id')::uuid
    order by 1
  loop
    insert into public.invoice_items (
      invoice_id, product_id, product_name, unit,
      unit_price_paisa, quantity, line_total_paisa
    )
    values (
      v_invoice_id, v_line.product_id, v_line.name, v_line.unit,
      v_line.price, v_line.quantity, round(v_line.quantity * v_line.price)::bigint
    );
    insert into public.stock_movements (branch_id, product_id, type, quantity, reference)
    values (p_branch_id, v_line.product_id, 'sale', -v_line.quantity, v_number);
  end loop;

  return query select v_invoice_id, v_number;
end;
$$;

revoke all on function public.create_invoice(uuid, jsonb, bigint, bigint, text, text) from public, anon;
grant execute on function public.create_invoice(uuid, jsonb, bigint, bigint, text, text) to authenticated;

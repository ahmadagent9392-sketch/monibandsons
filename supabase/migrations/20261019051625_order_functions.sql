-- Cart and order form (009). Anonymous visitors get NO table access.
--   * place_order: the only way an order gets in. Validates everything, reads
--     prices and stock itself, writes order + lines + first history row + number
--     in one transaction.
--   * site_pickup_shops: active shops a pickup order may name (009 D1).
--   * catalog_cart: fresh card data for the product ids in a browser cart (009 P1).
-- Staff read orders through RLS (009 P8). Nobody writes the order tables
-- directly in 009; status changes come with 010.

revoke all on public.orders, public.order_items, public.order_status_history, public.order_counters from anon;
revoke insert, update, delete, truncate
  on public.orders, public.order_items, public.order_status_history, public.order_counters
  from authenticated;
-- The counter is never read through the API (RLS on, no policy, no grant).
revoke select on public.order_counters from authenticated;

create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function private.set_updated_at();

-- 009 P8: owner and online_staff read every order; branch_manager reads pickup
-- orders of their branches and delivery orders that have no branch yet; anyone
-- else (cashier, inactive, no profile) reads none. A null role falls to `else`.
create or replace function private.can_read_order(p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    case private.current_staff_role()
      when 'owner' then true
      when 'online_staff' then true
      when 'branch_manager' then p_branch_id is null or private.has_branch(p_branch_id)
      else false
    end,
    false
  )
$$;

revoke all on function private.can_read_order(uuid) from public, anon;
grant execute on function private.can_read_order(uuid) to authenticated;

create policy "orders_select_staff" on public.orders
  for select to authenticated
  using ((select private.can_read_order(branch_id)));

create policy "order_items_select_staff" on public.order_items
  for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and (select private.can_read_order(o.branch_id))
  ));

create policy "order_status_history_select_staff" on public.order_status_history
  for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and (select private.can_read_order(o.branch_id))
  ));

-- Active shops only (godowns are not for pickup). The id is needed to name the
-- shop in place_order; no code or timestamps.
create or replace function public.site_pickup_shops()
returns table (id uuid, name text, address text)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.name, b.address
  from public.branches b
  where b.is_active
    and b.kind = 'shop'
  order by b.name, b.id;
$$;

-- Card data for up to 30 cart product ids. Only active products in active
-- categories are returned (the 006 rule: anything else is invisible on the
-- public site), so an id that is missing from the result is "no longer
-- available". in_stock as in the catalogue; never a quantity.
create or replace function public.catalog_cart(p_ids uuid[])
returns table (
  id uuid,
  slug text,
  name text,
  unit text,
  retail_price_paisa bigint,
  image_path text,
  in_stock boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_ids is null or cardinality(p_ids) > 30 then
    raise exception 'order:too_many_lines' using errcode = 'check_violation';
  end if;

  return query
  select p.id, p.slug, p.name, p.unit, p.retail_price_paisa, p.image_path,
         private.product_in_stock(p.id)
  from public.products p
  join public.categories c on c.id = p.category_id
  where p.id = any (p_ids)
    and p.is_active
    and c.is_active
  order by p.name, p.id;
end;
$$;

-- Places a Pending order (009 P2-P6). Anyone may call it (anon and staff).
--
-- p_customer: {"name", "phone", "email", "fulfilment": "pickup"|"delivery",
--              "branch_id" (pickup), "delivery_address" (delivery),
--              "payment_method": "cod"|"bank_transfer", "note"}
-- p_lines:    [{"product_id": "<uuid>", "quantity": <whole number 1..999>}, ...]
--
-- Every refusal raises check_violation (23514) with the message `order:<code>`
-- (and the product id in DETAIL for product codes), which the app maps to text;
-- the database text itself is never shown to a customer. Nothing is saved and
-- no number is used on a refusal (the counter update rolls back with the rest).
-- Prices, names and units come from `products`; the request carries none.
create or replace function public.place_order(p_customer jsonb, p_lines jsonb)
returns table (order_id uuid, order_number text, order_total_paisa bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_name text;
  v_phone text;
  v_email text;
  v_fulfilment text;
  v_payment text;
  v_branch_text text;
  v_branch_id uuid;
  v_address text;
  v_note text;
  v_count int;
  v_distinct int;
  v_line record;
  v_product record;
  v_total bigint := 0;
  v_year int := extract(year from (now() at time zone 'Asia/Karachi'))::int;
  v_seq int;
  v_number text;
  v_order_id uuid;
begin
  if p_customer is null or jsonb_typeof(p_customer) <> 'object' then
    raise exception 'order:bad_request' using errcode = 'check_violation';
  end if;

  -- Text fields: trimmed (spaces, tabs, line breaks), empty becomes null.
  v_name := nullif(btrim(coalesce(p_customer->>'name', ''), E' \t\r\n'), '');
  v_phone := nullif(btrim(coalesce(p_customer->>'phone', ''), E' \t\r\n'), '');
  v_email := nullif(btrim(coalesce(p_customer->>'email', ''), E' \t\r\n'), '');
  v_address := nullif(btrim(coalesce(p_customer->>'delivery_address', ''), E' \t\r\n'), '');
  v_note := nullif(btrim(coalesce(p_customer->>'note', ''), E' \t\r\n'), '');
  v_fulfilment := p_customer->>'fulfilment';
  v_payment := p_customer->>'payment_method';
  v_branch_text := btrim(coalesce(p_customer->>'branch_id', ''));

  if v_name is null or char_length(v_name) > 100 then
    raise exception 'order:bad_name' using errcode = 'check_violation';
  end if;
  if v_phone is null or v_phone !~ '^[0-9+ -]{7,20}$' then
    raise exception 'order:bad_phone' using errcode = 'check_violation';
  end if;
  if v_email is not null and (
    char_length(v_email) > 200
    or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
  ) then
    raise exception 'order:bad_email' using errcode = 'check_violation';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'order:bad_note' using errcode = 'check_violation';
  end if;
  if v_payment is null or v_payment not in ('cod', 'bank_transfer') then
    raise exception 'order:bad_payment' using errcode = 'check_violation';
  end if;

  if v_fulfilment = 'pickup' then
    -- 009 D1: an active shop; the address is not kept for pickup.
    if v_branch_text !~ v_uuid_re then
      raise exception 'order:bad_shop' using errcode = 'check_violation';
    end if;
    select b.id into v_branch_id
    from public.branches b
    where b.id = v_branch_text::uuid and b.is_active and b.kind = 'shop';
    if v_branch_id is null then
      raise exception 'order:bad_shop' using errcode = 'check_violation';
    end if;
    v_address := null;
  elsif v_fulfilment = 'delivery' then
    -- No branch until staff assign one (009 D1).
    if v_address is null or char_length(v_address) > 500 then
      raise exception 'order:bad_address' using errcode = 'check_violation';
    end if;
    v_branch_id := null;
  else
    raise exception 'order:bad_fulfilment' using errcode = 'check_violation';
  end if;

  -- 009 P2: 1 to 30 lines, each a known shape, no product twice.
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 1 then
    raise exception 'order:empty_cart' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_lines) > 30 then
    raise exception 'order:too_many_lines' using errcode = 'check_violation';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_lines) as e
    -- CASE, not OR: SQL does not promise to short-circuit, and a cast of a
    -- non-number would fail with a different error.
    where case
      when jsonb_typeof(e) <> 'object' then true
      when jsonb_typeof(e->'product_id') is distinct from 'string' then true
      when (e->>'product_id') !~ v_uuid_re then true
      when jsonb_typeof(e->'quantity') is distinct from 'number' then true
      else (e->>'quantity')::numeric <> trunc((e->>'quantity')::numeric)
        or (e->>'quantity')::numeric not between 1 and 999
    end
  ) then
    raise exception 'order:bad_line' using errcode = 'check_violation';
  end if;
  select count(*), count(distinct lower(e->>'product_id')) into v_count, v_distinct
  from jsonb_array_elements(p_lines) as e;
  if v_count <> v_distinct then
    raise exception 'order:duplicate_product' using errcode = 'check_violation';
  end if;

  -- 009 D4: every product active, in an active category and in stock. Rows are
  -- share-locked in id order so a product cannot be switched off half way.
  for v_line in
    select (e->>'product_id')::uuid as product_id
    from jsonb_array_elements(p_lines) as e
    order by 1
  loop
    perform 1
    from public.products p
    join public.categories c on c.id = p.category_id
    where p.id = v_line.product_id and p.is_active and c.is_active
    for share of p;
    if not found then
      raise exception 'order:product_unavailable'
        using errcode = 'check_violation', detail = v_line.product_id::text;
    end if;
    if not private.product_in_stock(v_line.product_id) then
      raise exception 'order:out_of_stock'
        using errcode = 'check_violation', detail = v_line.product_id::text;
    end if;
  end loop;

  -- 009 P5: next number of the year. The counter row lock serialises orders
  -- and is rolled back with everything else on a failure.
  insert into public.order_counters as oc (year, last_seq)
  values (v_year, 1)
  on conflict (year) do update set last_seq = oc.last_seq + 1
  returning oc.last_seq into v_seq;
  v_number := 'WEB-' || v_year::text || '-' || lpad(v_seq::text, 6, '0');

  -- The total is filled in after the lines (009 P4).
  insert into public.orders (
    number, year, seq, status, fulfilment, payment_method, branch_id,
    customer_name, customer_phone, customer_email, delivery_address, note, total_paisa
  )
  values (
    v_number, v_year, v_seq, 'pending', v_fulfilment::public.order_fulfilment,
    v_payment::public.payment_method, v_branch_id,
    v_name, v_phone, v_email, v_address, v_note, 0
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, product_id, product_name, unit, unit_price_paisa, quantity, line_total_paisa
  )
  select v_order_id, p.id, p.name, p.unit, p.retail_price_paisa,
         (e->>'quantity')::int, p.retail_price_paisa * (e->>'quantity')::int
  from jsonb_array_elements(p_lines) as e
  join public.products p on p.id = (e->>'product_id')::uuid;

  select coalesce(sum(i.line_total_paisa), 0)::bigint into v_total
  from public.order_items i
  where i.order_id = v_order_id;

  update public.orders set total_paisa = v_total where id = v_order_id;

  -- 009 P6: first history entry, by the customer (changed_by null).
  insert into public.order_status_history (order_id, from_status, to_status, changed_by)
  values (v_order_id, null, 'pending', null);

  return query select v_order_id, v_number, v_total;
end;
$$;

revoke all on function public.site_pickup_shops() from public;
revoke all on function public.catalog_cart(uuid[]) from public;
revoke all on function public.place_order(jsonb, jsonb) from public;
grant execute on function public.site_pickup_shops() to anon, authenticated;
grant execute on function public.catalog_cart(uuid[]) to anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb) to anon, authenticated;

-- 013: customer order tracking. One anonymous-callable function; no table or
-- policy change. Every miss gives the same refusal (013 P1), and the result holds
-- only the public fields (013 P2): no customer name, phone, email, address or
-- note, no reason, no actor, and no branch for a delivery order.
create or replace function public.track_order(p_number text, p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_digits text := private.normalise_phone(p_phone);
  v_order record;
  v_shop text;
  v_lines jsonb;
  v_history jsonb;
begin
  select o.id, o.number, o.status, o.fulfilment, o.payment_method,
         o.payment_proof_status, o.created_at, o.total_paisa, o.branch_id
    into v_order
  from public.orders o
  where o.number = btrim(coalesce(p_number, ''))
    and v_digits <> ''
    and private.normalise_phone(o.customer_phone) = v_digits;

  if v_order.id is null then
    raise exception 'order:track_not_found' using errcode = 'check_violation';
  end if;

  -- The shop name is shown for pickup only; a delivery order never names a branch.
  if v_order.fulfilment = 'pickup' and v_order.branch_id is not null then
    select b.name into v_shop from public.branches b where b.id = v_order.branch_id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'name', i.product_name,
           'unit', i.unit,
           'unit_price_paisa', i.unit_price_paisa,
           'quantity', i.quantity,
           'line_total_paisa', i.line_total_paisa
         ) order by i.product_name, i.id), '[]'::jsonb)
    into v_lines
  from public.order_items i
  where i.order_id = v_order.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'status', h.to_status,
           'at', h.created_at
         ) order by h.created_at, h.id), '[]'::jsonb)
    into v_history
  from public.order_status_history h
  where h.order_id = v_order.id;

  return jsonb_build_object(
    'number', v_order.number,
    'status', v_order.status,
    'fulfilment', v_order.fulfilment,
    'payment_method', v_order.payment_method,
    'payment_proof_status', v_order.payment_proof_status,
    'created_at', v_order.created_at,
    'total_paisa', v_order.total_paisa,
    'pickup_shop', v_shop,
    'lines', v_lines,
    'history', v_history
  );
end;
$$;

revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;

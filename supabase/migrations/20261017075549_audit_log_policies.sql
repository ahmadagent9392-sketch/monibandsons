-- audit_log: insert-only ledger of sensitive changes (domain invariant 4).
-- Only the owner can read it. Nobody can write it directly: rows come from
-- SECURITY DEFINER triggers like the one below. Anonymous gets nothing.

revoke all on public.audit_log from anon;
revoke insert, update, delete, truncate on public.audit_log from authenticated;

create policy "audit_log_select_owner" on public.audit_log
  for select to authenticated
  using ((select private.is_owner()));

-- Record a product's initial price and every later price change.
-- SECURITY DEFINER because the caller has no insert right on audit_log.
create or replace function private.audit_product_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_log (actor_id, entity, entity_id, action, new_values)
    values (
      (select auth.uid()),
      'products',
      new.id,
      'price_set',
      jsonb_build_object('retail_price_paisa', new.retail_price_paisa)
    );
  elsif new.retail_price_paisa is distinct from old.retail_price_paisa then
    insert into public.audit_log (actor_id, entity, entity_id, action, old_values, new_values)
    values (
      (select auth.uid()),
      'products',
      new.id,
      'price_change',
      jsonb_build_object('retail_price_paisa', old.retail_price_paisa),
      jsonb_build_object('retail_price_paisa', new.retail_price_paisa)
    );
  end if;
  return null;
end;
$$;

revoke all on function private.audit_product_price() from public, anon, authenticated;

create trigger products_audit_price_insert
  after insert on public.products
  for each row execute function private.audit_product_price();

create trigger products_audit_price_update
  after update of retail_price_paisa on public.products
  for each row execute function private.audit_product_price();

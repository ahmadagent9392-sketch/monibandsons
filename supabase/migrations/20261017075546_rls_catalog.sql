-- RLS for categories and products.
-- Any active staff member reads; only the owner writes. Anonymous gets nothing.
-- Nobody can delete (deactivate instead).

revoke all on public.categories, public.products from anon;
revoke delete, truncate on public.categories, public.products from authenticated;

create policy "categories_select_active_staff" on public.categories
  for select to authenticated
  using ((select private.current_staff_role()) is not null);

create policy "categories_insert_owner" on public.categories
  for insert to authenticated
  with check ((select private.is_owner()));

create policy "categories_update_owner" on public.categories
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

create policy "products_select_active_staff" on public.products
  for select to authenticated
  using ((select private.current_staff_role()) is not null);

create policy "products_insert_owner" on public.products
  for insert to authenticated
  with check ((select private.is_owner()));

create policy "products_update_owner" on public.products
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function private.set_updated_at();

create trigger products_set_updated_at
  before update on public.products
  for each row execute function private.set_updated_at();

-- Website content admin (008). Only the active owner reads and writes
-- `site_banners` and `featured_products` (008 D1); anonymous visitors get NO
-- table access and read the home page content through two read-only
-- SECURITY DEFINER functions that return public fields only:
--   * site_banners_public: up to 5 active banners (008 P4).
--   * catalog_featured: up to 8 featured products that are active in an active
--     category (008 P5), with the same in_stock flag as the catalogue (006).
-- Banners may be deleted, featured entries removed (008 P6).

revoke all on public.site_banners, public.featured_products from anon;
revoke truncate on public.site_banners, public.featured_products from authenticated;

create policy "site_banners_select_owner" on public.site_banners
  for select to authenticated
  using ((select private.is_owner()));

create policy "site_banners_insert_owner" on public.site_banners
  for insert to authenticated
  with check ((select private.is_owner()));

create policy "site_banners_update_owner" on public.site_banners
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

create policy "site_banners_delete_owner" on public.site_banners
  for delete to authenticated
  using ((select private.is_owner()));

create policy "featured_products_select_owner" on public.featured_products
  for select to authenticated
  using ((select private.is_owner()));

create policy "featured_products_insert_owner" on public.featured_products
  for insert to authenticated
  with check ((select private.is_owner()));

create policy "featured_products_update_owner" on public.featured_products
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

create policy "featured_products_delete_owner" on public.featured_products
  for delete to authenticated
  using ((select private.is_owner()));

create trigger site_banners_set_updated_at
  before update on public.site_banners
  for each row execute function private.set_updated_at();

-- Public bucket for banner images (008 P3), same limits as product-images.
-- Public URLs need no policy. The owner needs select as well as write, because
-- Storage reads the row before it updates or deletes it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'site-images',
  'site-images',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create policy "site_images_select_owner" on storage.objects
  for select to authenticated
  using (bucket_id = 'site-images' and (select private.is_owner()));

create policy "site_images_insert_owner" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-images' and (select private.is_owner()));

create policy "site_images_update_owner" on storage.objects
  for update to authenticated
  using (bucket_id = 'site-images' and (select private.is_owner()))
  with check (bucket_id = 'site-images' and (select private.is_owner()));

create policy "site_images_delete_owner" on storage.objects
  for delete to authenticated
  using (bucket_id = 'site-images' and (select private.is_owner()));

create or replace function public.site_banners_public()
returns table (id uuid, title text, subtitle text, image_path text, link_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.title, b.subtitle, b.image_path, b.link_url
  from public.site_banners b
  where b.is_active
  order by b.sort_order, b.created_at, b.id
  limit 5;
$$;

create or replace function public.catalog_featured()
returns table (
  id uuid,
  slug text,
  name text,
  unit text,
  retail_price_paisa bigint,
  image_path text,
  category_slug text,
  category_name text,
  in_stock boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id, p.slug, p.name, p.unit, p.retail_price_paisa, p.image_path,
    c.slug, c.name, private.product_in_stock(p.id)
  from public.featured_products f
  join public.products p on p.id = f.product_id
  join public.categories c on c.id = p.category_id
  where p.is_active
    and c.is_active
  order by f.sort_order, p.name, p.id
  limit 8;
$$;

revoke all on function public.site_banners_public() from public;
revoke all on function public.catalog_featured() from public;
grant execute on function public.site_banners_public() to anon, authenticated;
grant execute on function public.catalog_featured() to anon, authenticated;

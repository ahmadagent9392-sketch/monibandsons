-- Public bucket for product images. Public read is deliberate: the images are
-- shown on the public website (feature 006). Only the owner may write.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- Public URLs need no policy. The owner needs select as well as write, because
-- Storage reads the row before it updates or deletes it.
create policy "product_images_select_owner" on storage.objects
  for select to authenticated
  using (bucket_id = 'product-images' and (select private.is_owner()));

create policy "product_images_insert_owner" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and (select private.is_owner()));

create policy "product_images_update_owner" on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and (select private.is_owner()))
  with check (bucket_id = 'product-images' and (select private.is_owner()));

create policy "product_images_delete_owner" on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and (select private.is_owner()));

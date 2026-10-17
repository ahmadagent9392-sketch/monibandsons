-- Business website (007). Anonymous visitors get NO table access.
--   * submit_inquiry: the only way a message gets into `inquiries`.
--   * set_inquiry_handled: owner marks a message handled / new again.
--   * site_branches: public list of active shops (name, address, phone only).
-- Only the active owner can read `inquiries` (007 D1). Nobody inserts, updates
-- or deletes it directly. Deleting is left to the service role, only so the RLS
-- tests can clean up; the app never deletes.

revoke all on public.inquiries from anon;
revoke insert, update, delete, truncate on public.inquiries from authenticated;

create policy "inquiries_select_owner" on public.inquiries
  for select to authenticated
  using ((select private.is_owner()));

-- Table check constraints do the validation (length, phone and email format).
-- Bad input raises check_violation (23514) and saves nothing.
create or replace function public.submit_inquiry(
  p_name text,
  p_phone text,
  p_email text,
  p_topic public.inquiry_topic,
  p_message text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.inquiries (name, phone, email, topic, message)
  values (
    btrim(coalesce(p_name, '')),
    btrim(coalesce(p_phone, '')),
    nullif(btrim(coalesce(p_email, '')), ''),
    coalesce(p_topic, 'general'),
    btrim(coalesce(p_message, ''))
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Owner only. The role check is "is distinct from", so a null role (inactive
-- user, no profile, anonymous) is refused too (the 004 null-role trap).
create or replace function public.set_inquiry_handled(p_id uuid, p_handled boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if private.current_staff_role() is distinct from 'owner'::public.staff_role then
    raise exception 'Only the owner can mark inquiries handled'
      using errcode = 'insufficient_privilege';
  end if;
  if p_handled is null then
    raise exception 'handled must be true or false'
      using errcode = 'check_violation';
  end if;

  update public.inquiries
  set handled_at = case when p_handled then now() end,
      handled_by = case when p_handled then (select auth.uid()) end
  where id = p_id;

  if not found then
    raise exception 'Inquiry not found'
      using errcode = 'no_data_found';
  end if;
end;
$$;

-- Active shops only (godowns are not public). No code, id or timestamps.
create or replace function public.site_branches()
returns table (name text, address text, phone text)
language sql
stable
security definer
set search_path = ''
as $$
  select b.name, b.address, b.phone
  from public.branches b
  where b.is_active
    and b.kind = 'shop'
  order by b.name, b.id;
$$;

revoke all on function public.submit_inquiry(text, text, text, public.inquiry_topic, text) from public;
revoke all on function public.set_inquiry_handled(uuid, boolean) from public, anon;
revoke all on function public.site_branches() from public;
grant execute on function public.submit_inquiry(text, text, text, public.inquiry_topic, text) to anon, authenticated;
grant execute on function public.set_inquiry_handled(uuid, boolean) to authenticated;
grant execute on function public.site_branches() to anon, authenticated;

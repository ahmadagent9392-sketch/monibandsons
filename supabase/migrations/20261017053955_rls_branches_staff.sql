-- RLS for branches, staff_profiles, staff_branches.
-- Anonymous gets nothing. Nobody can delete branches or profiles (deactivate instead).

revoke all on public.branches, public.staff_profiles, public.staff_branches from anon;
revoke delete, truncate on public.branches, public.staff_profiles from authenticated;

-- branches: any active staff reads; only the owner writes.
create policy "branches_select_active_staff" on public.branches
  for select to authenticated
  using ((select private.current_staff_role()) is not null);

create policy "branches_insert_owner" on public.branches
  for insert to authenticated
  with check ((select private.is_owner()));

create policy "branches_update_owner" on public.branches
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- staff_profiles: an active user reads their own row; the owner reads and writes all.
create policy "staff_profiles_select_self_or_owner" on public.staff_profiles
  for select to authenticated
  using (
    (user_id = (select auth.uid()) and is_active)
    or (select private.is_owner())
  );

create policy "staff_profiles_insert_owner" on public.staff_profiles
  for insert to authenticated
  with check ((select private.is_owner()));

create policy "staff_profiles_update_owner" on public.staff_profiles
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- staff_branches: an active user reads their own links; the owner reads and writes all.
create policy "staff_branches_select_self_or_owner" on public.staff_branches
  for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select private.current_staff_role()) is not null)
    or (select private.is_owner())
  );

create policy "staff_branches_insert_owner" on public.staff_branches
  for insert to authenticated
  with check ((select private.is_owner()));

create policy "staff_branches_delete_owner" on public.staff_branches
  for delete to authenticated
  using ((select private.is_owner()));

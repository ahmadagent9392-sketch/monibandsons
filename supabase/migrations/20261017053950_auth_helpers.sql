-- Helper functions for RLS policies. They live in a private schema that the
-- API does not expose. SECURITY DEFINER lets them read staff tables without
-- recursing into those tables' own RLS policies.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Role of the current user, or null when they have no profile or are inactive.
create or replace function private.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.staff_profiles p
  where p.user_id = (select auth.uid())
    and p.is_active
$$;

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_staff_role() = 'owner', false)
$$;

-- True for an active owner (all branches) or an active user linked to the branch.
create or replace function private.has_branch(target_branch uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_owner()
    or exists (
      select 1
      from public.staff_branches sb
      join public.staff_profiles p on p.user_id = sb.user_id
      where sb.user_id = (select auth.uid())
        and sb.branch_id = target_branch
        and p.is_active
    )
$$;

revoke all on function private.current_staff_role() from public, anon;
revoke all on function private.is_owner() from public, anon;
revoke all on function private.has_branch(uuid) from public, anon;
grant execute on function private.current_staff_role() to authenticated;
grant execute on function private.is_owner() to authenticated;
grant execute on function private.has_branch(uuid) to authenticated;

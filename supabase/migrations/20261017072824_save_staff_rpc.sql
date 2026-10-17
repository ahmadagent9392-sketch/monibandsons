-- save_staff: create or update a staff profile and replace its branch links in
-- ONE transaction (a function body is atomic: any error rolls everything back).
--
-- SECURITY INVOKER on purpose: it runs with the CALLER's privileges, so the
-- existing RLS policies still decide who may write. Only the owner passes them;
-- everyone else gets an insufficient_privilege error. Nothing here bypasses RLS.
--
-- The auth user is created separately (Auth Admin API) before this is called.

create or replace function public.save_staff(
  p_user_id uuid,
  p_full_name text,
  p_role public.staff_role,
  p_branch_ids uuid[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_branch_ids uuid[];
begin
  select coalesce(array_agg(distinct b), '{}'::uuid[])
  into v_branch_ids
  from unnest(coalesce(p_branch_ids, '{}'::uuid[])) as b;

  -- Branch-count rules per role (also validated in the app with Zod).
  if p_role = 'cashier' and cardinality(v_branch_ids) <> 1 then
    raise exception 'A cashier must have exactly one branch'
      using errcode = 'check_violation';
  elsif p_role = 'branch_manager' and cardinality(v_branch_ids) < 1 then
    raise exception 'A branch manager must have at least one branch'
      using errcode = 'check_violation';
  elsif p_role = 'owner' and cardinality(v_branch_ids) <> 0 then
    raise exception 'An owner sees every branch and is not assigned to any'
      using errcode = 'check_violation';
  end if;

  -- is_active is deliberately not touched here (deactivation is its own action).
  insert into public.staff_profiles (user_id, full_name, role)
  values (p_user_id, p_full_name, p_role)
  on conflict (user_id) do update
    set full_name = excluded.full_name,
        role = excluded.role;

  delete from public.staff_branches
  where user_id = p_user_id
    and not (branch_id = any (v_branch_ids));

  insert into public.staff_branches (user_id, branch_id)
  select p_user_id, b
  from unnest(v_branch_ids) as b
  on conflict do nothing;
end;
$$;

revoke all on function public.save_staff(uuid, text, public.staff_role, uuid[])
  from public, anon;
grant execute on function public.save_staff(uuid, text, public.staff_role, uuid[])
  to authenticated;

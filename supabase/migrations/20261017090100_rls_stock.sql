-- RLS for stock_movements and stock_thresholds (003 D3/D4).
-- Read: owner, branch_manager and cashier, for branches they are linked to
-- (the owner for all). Anonymous and online_staff get nothing.
-- stock_movements is append-only and written ONLY by the record_* functions:
-- no insert/update/delete for any signed-in user. Deleting is left to the
-- service role, used by the RLS tests to clean up after themselves.
-- stock_thresholds: written by the owner, or a branch_manager of that branch.

revoke all on public.stock_movements, public.stock_thresholds from anon;
revoke insert, update, delete, truncate on public.stock_movements from authenticated;
revoke truncate on public.stock_thresholds from authenticated;

create policy "stock_movements_select_branch_staff" on public.stock_movements
  for select to authenticated
  using (
    (select private.current_staff_role()) in ('owner', 'branch_manager', 'cashier')
    and (select private.has_branch(branch_id))
  );

create policy "stock_thresholds_select_branch_staff" on public.stock_thresholds
  for select to authenticated
  using (
    (select private.current_staff_role()) in ('owner', 'branch_manager', 'cashier')
    and (select private.has_branch(branch_id))
  );

create policy "stock_thresholds_insert_manager" on public.stock_thresholds
  for insert to authenticated
  with check (
    (select private.current_staff_role()) in ('owner', 'branch_manager')
    and (select private.has_branch(branch_id))
  );

create policy "stock_thresholds_update_manager" on public.stock_thresholds
  for update to authenticated
  using (
    (select private.current_staff_role()) in ('owner', 'branch_manager')
    and (select private.has_branch(branch_id))
  )
  with check (
    (select private.current_staff_role()) in ('owner', 'branch_manager')
    and (select private.has_branch(branch_id))
  );

create policy "stock_thresholds_delete_manager" on public.stock_thresholds
  for delete to authenticated
  using (
    (select private.current_staff_role()) in ('owner', 'branch_manager')
    and (select private.has_branch(branch_id))
  );

create trigger stock_thresholds_set_updated_at
  before update on public.stock_thresholds
  for each row execute function private.set_updated_at();

-- The ledger is append-only even for roles that bypass grants and RLS.
create or replace function private.stock_movements_no_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'stock_movements is append-only; record an adjustment instead'
    using errcode = 'restrict_violation';
end;
$$;

create trigger stock_movements_no_update
  before update on public.stock_movements
  for each row execute function private.stock_movements_no_update();

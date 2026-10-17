-- RLS for invoices, invoice_items and invoice_counters (004).
-- Read: owner, and branch_manager / cashier for branches they are linked to.
-- online_staff and anonymous get nothing.
-- Invoices are immutable and written ONLY by create_invoice: no insert/update/delete
-- for any signed-in user, and updates are blocked even for roles that bypass
-- grants and RLS. Deleting is left to the service role, used by the RLS tests to
-- clean up after themselves.
-- invoice_counters is touched only by create_invoice: RLS on, no policies, no grants.

revoke all on public.invoices, public.invoice_items, public.invoice_counters from anon;
revoke all on public.invoice_counters from authenticated;
revoke insert, update, delete, truncate on public.invoices, public.invoice_items from authenticated;

create policy "invoices_select_branch_staff" on public.invoices
  for select to authenticated
  using (
    (select private.current_staff_role()) in ('owner', 'branch_manager', 'cashier')
    and (select private.has_branch(branch_id))
  );

-- Visible exactly when the parent invoice is visible (invoices' own RLS applies).
create policy "invoice_items_select_branch_staff" on public.invoice_items
  for select to authenticated
  using (
    exists (select 1 from public.invoices i where i.id = invoice_id)
  );

create or replace function private.invoices_no_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is immutable; invoices cannot be edited', tg_table_name
    using errcode = 'restrict_violation';
end;
$$;

create trigger invoices_no_update
  before update on public.invoices
  for each row execute function private.invoices_no_update();

create trigger invoice_items_no_update
  before update on public.invoice_items
  for each row execute function private.invoices_no_update();

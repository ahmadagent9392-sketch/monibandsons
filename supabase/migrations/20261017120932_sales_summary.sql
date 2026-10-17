-- Sales totals per day / month / whole range, per branch (005).
-- SECURITY INVOKER on purpose: the caller's RLS on public.invoices applies
-- (20261017100400_rls_sales.sql), so owner sees all branches, branch_manager and
-- cashier only their own, online_staff and inactive users nothing. No role logic
-- is repeated here. Aggregating in Postgres avoids the 1000-row API limit.
--
-- p_from / p_to: inclusive dates in Asia/Karachi time (the zone that sets the
--   invoice year, 004 D2). A sale at 00:30 Karachi counts on that Karachi day.
-- p_grain: 'day' | 'month' | 'total'. period is the first day of the day/month;
--   for 'total' it is p_from (one row per branch for the whole range).
-- p_branch_id: null for every branch the caller may see.
-- Branches without sales in the range return no row; the app fills the zeros.
-- Range limit: under 1830 days (src/lib/reports/period.ts MAX_RANGE_DAYS).

create or replace function public.sales_summary(
  p_from date,
  p_to date,
  p_grain text,
  p_branch_id uuid default null
)
returns table (
  period date,
  branch_id uuid,
  invoice_count int,
  subtotal_paisa bigint,
  discount_paisa bigint,
  total_paisa bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_from is null or p_to is null then
    raise exception 'A start and an end date are required'
      using errcode = 'check_violation';
  end if;
  if p_grain is null or p_grain not in ('day', 'month', 'total') then
    raise exception 'Grain must be day, month or total'
      using errcode = 'check_violation';
  end if;
  if p_from > p_to then
    raise exception 'The start date is after the end date'
      using errcode = 'check_violation';
  end if;
  if p_to - p_from >= 1830 then
    raise exception 'The date range is too long (limit 1830 days)'
      using errcode = 'check_violation';
  end if;

  return query
  select
    case p_grain
      when 'total' then p_from
      else date_trunc(p_grain, i.created_at at time zone 'Asia/Karachi')::date
    end as period,
    i.branch_id,
    count(*)::int as invoice_count,
    coalesce(sum(i.subtotal_paisa), 0)::bigint as subtotal_paisa,
    coalesce(sum(i.discount_paisa), 0)::bigint as discount_paisa,
    coalesce(sum(i.total_paisa), 0)::bigint as total_paisa
  from public.invoices i
  where i.created_at >= p_from::timestamp at time zone 'Asia/Karachi'
    and i.created_at < (p_to + 1)::timestamp at time zone 'Asia/Karachi'
    and (p_branch_id is null or i.branch_id = p_branch_id)
  group by 1, 2
  order by 1, 2;
end;
$$;

revoke all on function public.sales_summary(date, date, text, uuid) from public, anon;
grant execute on function public.sales_summary(date, date, text, uuid) to authenticated;

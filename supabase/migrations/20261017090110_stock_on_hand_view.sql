-- Stock on hand per (branch, product), derived from the ledger (never stored).
-- security_invoker: the caller's RLS on stock_movements / stock_thresholds
-- applies, so users only see their own branches.
-- A threshold with no movements yet shows on_hand = 0.
-- Low rule (proposed, domain.md Q18): a threshold exists and on_hand <= it.

create view public.stock_on_hand
with (security_invoker = true) as
select
  coalesce(m.branch_id, t.branch_id) as branch_id,
  coalesce(m.product_id, t.product_id) as product_id,
  coalesce(m.on_hand, 0)::numeric(12, 3) as on_hand,
  t.min_quantity,
  (t.min_quantity is not null and coalesce(m.on_hand, 0) <= t.min_quantity) as is_low
from (
  select branch_id, product_id, sum(quantity) as on_hand
  from public.stock_movements
  group by branch_id, product_id
) m
full join public.stock_thresholds t
  on t.branch_id = m.branch_id and t.product_id = m.product_id;

revoke all on public.stock_on_hand from anon;
grant select on public.stock_on_hand to authenticated;

-- 014: rate limits in the database. The table rate_limit_hits comes from Drizzle
-- (previous migration). This file adds RLS, check_rate_limit, and makes the five
-- public write/lookup functions server-only: the publishable key is public, so a
-- limit in Next.js alone could be skipped by calling /rest/v1/rpc directly. The
-- server actions call them with the secret key (service_role) after the limit check.
-- The catalogue read functions (catalog_*, site_*) stay anonymous.

alter table public.rate_limit_hits enable row level security;
revoke all on public.rate_limit_hits from anon, authenticated;
revoke all on sequence public.rate_limit_hits_id_seq from anon, authenticated;

-- true = allowed (and the hit is counted), false = over the limit (nothing is
-- inserted, so a blocked visitor does not extend their own block).
create or replace function public.check_rate_limit(
  p_bucket text,
  p_key_hash text,
  p_limit int,
  p_window_seconds int
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if coalesce(p_bucket, '') = '' or coalesce(p_key_hash, '') = ''
     or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds < 1 then
    raise exception 'rate_limit:bad_input' using errcode = 'check_violation';
  end if;

  -- One caller at a time per bucket + key, so parallel requests are counted right.
  perform pg_advisory_xact_lock(hashtextextended(p_bucket || ':' || p_key_hash, 0));

  delete from public.rate_limit_hits
  where bucket = p_bucket and created_at < now() - interval '1 day';

  select count(*) into v_count
  from public.rate_limit_hits
  where bucket = p_bucket
    and key_hash = p_key_hash
    and created_at > now() - make_interval(secs => p_window_seconds);

  if v_count >= p_limit then
    return false;
  end if;

  insert into public.rate_limit_hits (bucket, key_hash) values (p_bucket, p_key_hash);
  return true;
end;
$$;

revoke all on function public.check_rate_limit(text, text, int, int) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, text, int, int) to service_role;

-- Server-only from now on (014 D1).
revoke all on function public.place_order(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb) to service_role;

revoke all on function public.submit_inquiry(text, text, text, public.inquiry_topic, text) from public, anon, authenticated;
grant execute on function public.submit_inquiry(text, text, text, public.inquiry_topic, text) to service_role;

revoke all on function public.track_order(text, text) from public, anon, authenticated;
grant execute on function public.track_order(text, text) to service_role;

revoke all on function public.payment_slip_target(text, text) from public, anon, authenticated;
grant execute on function public.payment_slip_target(text, text) to service_role;

revoke all on function public.submit_payment_proof(text, text, text, text, bigint) from public, anon, authenticated;
grant execute on function public.submit_payment_proof(text, text, text, text, bigint) to service_role;

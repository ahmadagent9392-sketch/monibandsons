-- Fix for 20261017145100_site_inquiries_functions.sql, found by the RLS tests:
-- btrim() with no second argument strips spaces only, so a message made of
-- spaces and a newline was saved as non-empty. Trim tabs and line breaks too.
-- Same signature, so create or replace keeps the grants.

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
  v_ws constant text := E' \t\r\n';
begin
  insert into public.inquiries (name, phone, email, topic, message)
  values (
    btrim(coalesce(p_name, ''), v_ws),
    btrim(coalesce(p_phone, ''), v_ws),
    nullif(btrim(coalesce(p_email, ''), v_ws), ''),
    coalesce(p_topic, 'general'),
    btrim(coalesce(p_message, ''), v_ws)
  )
  returning id into v_id;
  return v_id;
end;
$$;

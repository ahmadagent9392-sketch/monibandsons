-- Public catalogue (006). Anonymous visitors get NO table access; the website
-- reads through these three read-only SECURITY DEFINER functions. They return
-- only public fields and an in_stock flag: never a quantity, branch or staff
-- column. Only active products in active categories are visible.
--
-- In stock (006 D1, interim until domain.md Q1): the product's stock on hand is
-- above 0 at any active branch (shop or godown), summed per branch.

create or replace function private.product_in_stock(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.stock_movements m
    join public.branches b on b.id = m.branch_id
    where m.product_id = p_product_id
      and b.is_active
    group by m.branch_id
    having sum(m.quantity) > 0
  );
$$;

revoke all on function private.product_in_stock(uuid) from public, anon, authenticated;

create or replace function public.catalog_categories()
returns table (id uuid, slug text, name text, product_count int)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.slug, c.name, count(p.id)::int as product_count
  from public.categories c
  join public.products p on p.category_id = c.id and p.is_active
  where c.is_active
  group by c.id, c.slug, c.name
  order by c.name, c.id;
$$;

create or replace function public.catalog_search(
  p_query text default null,
  p_category_slug text default null,
  p_limit int default 24,
  p_offset int default 0
)
returns table (
  id uuid,
  slug text,
  name text,
  unit text,
  retail_price_paisa bigint,
  image_path text,
  category_slug text,
  category_name text,
  in_stock boolean,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_pattern text;
begin
  if p_limit is null or p_limit < 1 or p_limit > 48 then
    raise exception 'Limit must be between 1 and 48'
      using errcode = 'check_violation';
  end if;
  if p_offset is null or p_offset < 0 or p_offset > 100000 then
    raise exception 'Offset must be between 0 and 100000'
      using errcode = 'check_violation';
  end if;
  if v_query is not null and char_length(v_query) > 100 then
    raise exception 'The search text is too long (limit 100 characters)'
      using errcode = 'check_violation';
  end if;

  if v_query is not null then
    -- Escape backslash first, then % and _, so they match as plain characters.
    v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  select
    p.id,
    p.slug,
    p.name,
    p.unit,
    p.retail_price_paisa,
    p.image_path,
    c.slug,
    c.name,
    private.product_in_stock(p.id),
    count(*) over ()
  from public.products p
  join public.categories c on c.id = p.category_id
  where p.is_active
    and c.is_active
    and (p_category_slug is null or c.slug = p_category_slug)
    and (v_pattern is null
         or p.name ilike v_pattern
         or coalesce(p.description, '') ilike v_pattern)
  order by p.name, p.id
  limit p_limit offset p_offset;
end;
$$;

create or replace function public.catalog_product(p_slug text)
returns table (
  id uuid,
  slug text,
  name text,
  description text,
  unit text,
  retail_price_paisa bigint,
  image_path text,
  category_slug text,
  category_name text,
  in_stock boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id, p.slug, p.name, p.description, p.unit, p.retail_price_paisa,
    p.image_path, c.slug, c.name, private.product_in_stock(p.id)
  from public.products p
  join public.categories c on c.id = p.category_id
  where p.slug = p_slug
    and p.is_active
    and c.is_active;
$$;

revoke all on function public.catalog_categories() from public;
revoke all on function public.catalog_search(text, text, int, int) from public;
revoke all on function public.catalog_product(text) from public;
grant execute on function public.catalog_categories() to anon, authenticated;
grant execute on function public.catalog_search(text, text, int, int) to anon, authenticated;
grant execute on function public.catalog_product(text) to anon, authenticated;

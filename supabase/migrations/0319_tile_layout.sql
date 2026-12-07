-- 0319: the portal's Per row (3/4/5) and Wide tiles follow the account (the user, 2 Dec: "make per row and wide
-- follow the account"), like the tile order (0309). { "cols": 3|4|5, "wide": ["kpi", ...] }.
alter table public.employees add column if not exists tile_layout jsonb;

create or replace function public.set_tile_layout(p_layout jsonb)
returns void language sql security definer set search_path = public as $$
  update employees
     set tile_layout = case when p_layout is null then null else jsonb_build_object(
           'cols', case when p_layout->>'cols' in ('3', '4', '5') then (p_layout->>'cols')::int else 3 end,
           'wide', coalesce((select jsonb_agg(w) from (select w from jsonb_array_elements_text(
                      case when jsonb_typeof(p_layout->'wide') = 'array' then p_layout->'wide' else '[]'::jsonb end) w
                    where length(w) <= 40 limit 40) x), '[]'::jsonb)) end
   where auth_user_id = auth.uid();
$$;
revoke all on function public.set_tile_layout(jsonb) from public, anon;
grant execute on function public.set_tile_layout(jsonb) to authenticated;

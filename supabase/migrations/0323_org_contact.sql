-- =====================================================================
-- Cyrix KPI  ·  0323  ·  Org chart: office number on Details
--
-- The user, 2 Dec: "and office number if any". Only official_phone (the
-- company number HR records, 57 of 1,217 on 2 Dec), never a personal one.
-- One person at a time, asked when somebody opens that card's Details,
-- so the chart never hands out every number in one download.
-- =====================================================================

create or replace function public.org_contact(p_id uuid)
returns table (official_phone text)
language sql stable security definer set search_path = public as $$
  select nullif(trim(e.official_phone), '')
  from employees e
  where auth.uid() is not null
    and e.id = p_id and e.is_active and e.account_type = 'employee'
$$;
revoke all on function public.org_contact(uuid) from public, anon;
grant execute on function public.org_contact(uuid) to authenticated;

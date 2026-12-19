-- =====================================================================
-- Cyrix KPI  ·  0356  ·  BEMMP's messages back in BEMMP's bell
--
-- The user, 19 Dec: Quotation tracker users get the device notification
-- but nothing in the bell. 0354 gave each app its messages by address and
-- left /bemmp out, so my_app_messages('bemmp') returned nothing (2,750
-- messages in 30 days). /bemmp is BEMMP's again.
-- =====================================================================

create or replace function public.message_app_of(p_kind text, p_url text)
returns text
language sql immutable as $$
  select case
    when p_kind = 'module' or coalesce(p_url, '') in ('', '/') then 'portal'
    when p_url like '/kpi%' or p_url like '/?r1=%' then 'kpi'
    when p_url like '/travel%' then 'travel'
    when p_url like '/bemmp%' then 'bemmp'
  end
$$;

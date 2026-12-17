-- =====================================================================
-- Cyrix KPI  ·  0354  ·  The portal's own bell for common messages
--
-- The user, 17 Dec: "dont give to kpi bell ok, add a bell here for common
-- notifications, ie kpi manager approved etc dont show here". A message
-- with no module of its own (HR's and SW Admin's sends to '/', birthday
-- wishes) and every new-module notice now sit in the portal's bell, no
-- longer in KPI's. KPI keeps what opens a KPI page (/kpi, Rank 1s);
-- Travel keeps what opens Travel; a module notice is the portal's.
-- message_app stays for anything else that calls it.
-- =====================================================================

create or replace function public.message_app_of(p_kind text, p_url text)
returns text
language sql immutable as $$
  select case
    when p_kind = 'module' or coalesce(p_url, '') in ('', '/') then 'portal'
    when p_url like '/kpi%' or p_url like '/?r1=%' then 'kpi'
    when p_url like '/travel%' then 'travel'
  end
$$;

create or replace function public.my_app_messages(p_app text)
returns table(id uuid, title text, body text, url text, created_at timestamptz, unread boolean, image text)
language sql stable security definer set search_path to 'public' as $$
  select m.id, m.title, m.body, m.url, m.created_at, i.read_at is null, m.image
  from push_inbox i join push_messages m on m.id = i.message_id
  where i.employee_id = current_employee_id()
    and i.dismissed_at is null
    and m.created_at > now() - interval '30 days'
    and coalesce(m.target->>'kind', '') <> 'digest'
    and message_app_of(m.kind, m.url) = p_app
  order by m.created_at desc
  limit 20
$$;

create or replace function public.mark_app_messages_read(p_app text)
returns void
language sql security definer set search_path to 'public' as $$
  update push_inbox i set read_at = now()
  from push_messages m
  where m.id = i.message_id and i.employee_id = current_employee_id() and i.read_at is null
    and message_app_of(m.kind, m.url) = p_app
$$;

-- =====================================================================
-- Cyrix KPI  ·  0325  ·  Lock the 40 open tables; connections by role
--
-- 1. Forty public tables added on 3 Nov 2026 (Procurement Hub / PI:
--    admin_accounts, roles, user_profiles, approvals, pi_records,
--    quotation_*, grn_receipts, ...) have row-level security OFF, and
--    anon and authenticated can select from them. With the public
--    publishable key anyone on the internet can read them through
--    /rest/v1. Checked 4 Dec 2026: zero /rest/v1 requests to any of them
--    in 24 h, all 40 are owned by postgres (bypassrls), so the PI server,
--    which connects directly, is not affected. Enabling RLS with no
--    policy closes the REST route and nothing else.
--
-- 2. testing_mode off. It lets SW Admin wipe one employee's KPI history
--    outright and was meant for the test phase.
--
-- 3. ops_conn_take() now also records who holds the connections
--    (by role and application), so the Ops chart can say which client
--    filled the pool. On 4 Dec 2026 the peak was 89 of 90 at 16:35 IST
--    with only 4-6 active: the pool was full of idle connections.
-- =====================================================================

set local lock_timeout = '3s';

do $$
declare t text;
begin
  for t in select tablename from pg_tables
           where schemaname = 'public' and not rowsecurity and tableowner = 'postgres'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

update app_settings set value = 'false'::jsonb where key = 'testing_mode';

alter table public.ops_conn_sample add column if not exists who jsonb;

create or replace function public.ops_conn_take()
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  insert into ops_conn_sample (at, used, active, max, who)
  select date_trunc('minute', now()),
         count(*)::int,
         count(*) filter (where state = 'active')::int,
         current_setting('max_connections')::int,
         (select jsonb_object_agg(k, n) from (
            select coalesce(usename, '?') || ' / ' || coalesce(nullif(split_part(application_name, ' ', 1), ''), '-') k, count(*) n
            from pg_stat_activity where datname = current_database() group by 1) w)
  from pg_stat_activity where datname = current_database()
  on conflict (at) do nothing;
  delete from ops_conn_sample where at < now() - interval '14 days';
end $$;

revoke all on function public.ops_conn_take() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity) then
    raise exception '0325: a public table still has RLS off';
  end if;
end $$;

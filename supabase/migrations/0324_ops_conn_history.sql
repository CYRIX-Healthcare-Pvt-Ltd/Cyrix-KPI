-- =====================================================================
-- Cyrix KPI  ·  0324  ·  Database connections over time, for the Ops page
--
-- On 3 Dec 2026, 149 pg_cron runs failed with "connection failed", only in
-- office hours (10:00-16:00 IST). The Ops page showed connections for this
-- moment only, so nobody could see whether the peak touched max_connections.
--
-- ops_conn_sample is one tiny row every 5 minutes: connections used, active
-- ones, max_connections. Kept 14 days. ops_conn_history(p_hours) returns it
-- in hourly buckets (peak used, peak active) with the failed cron runs of
-- the same hour next to it, so the page can draw both on one axis.
-- A gap in the samples is itself a signal: the sampler could not connect.
-- =====================================================================

create table if not exists public.ops_conn_sample (
  at     timestamptz primary key default now(),
  used   int not null,
  active int not null,
  max    int not null
);
alter table public.ops_conn_sample enable row level security;   -- no policy: only the functions below read it

create or replace function public.ops_conn_take()
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  insert into ops_conn_sample (at, used, active, max)
  select date_trunc('minute', now()),
         count(*)::int,
         count(*) filter (where state = 'active')::int,
         current_setting('max_connections')::int
  from pg_stat_activity where datname = current_database()
  on conflict (at) do nothing;
  delete from ops_conn_sample where at < now() - interval '14 days';
end $$;

create or replace function public.ops_conn_history(p_hours int default 72)
returns jsonb
language plpgsql security definer stable
set search_path = public, cron
as $$
begin
  if not is_ops_admin() then
    raise exception 'Ops admins only.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('at', h.hr, 'used', h.used, 'active', h.active, 'max', h.max,
                                        'samples', h.n, 'cron_failed', coalesce(f.n, 0)) order by h.hr)
    from (
      select date_trunc('hour', at) hr, max(used) used, max(active) active, max(max) max, count(*) n
      from ops_conn_sample
      where at > now() - make_interval(hours => least(greatest(p_hours, 1), 336))
      group by 1) h
    left join (
      select date_trunc('hour', start_time) hr, count(*) n
      from cron.job_run_details
      where status <> 'succeeded' and start_time > now() - make_interval(hours => least(greatest(p_hours, 1), 336))
      group by 1) f on f.hr = h.hr), '[]'::jsonb);
end $$;

revoke all on function public.ops_conn_take() from public, anon, authenticated;
revoke all on function public.ops_conn_history(int) from public, anon;
grant execute on function public.ops_conn_history(int) to authenticated;

select cron.schedule('ops-conn-sample', '*/5 * * * *', $$select public.ops_conn_take()$$);

do $$
begin
  if has_function_privilege('anon', 'public.ops_conn_history(int)', 'execute') then
    raise exception '0324: anon can call ops_conn_history';
  end if;
end $$;

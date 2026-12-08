-- =====================================================================
-- Cyrix KPI  ·  0330  ·  Maintenance mode history
--
-- app_settings keeps only the current maintenance setting: every switch
-- overwrites the one before, so "who turned it on last Tuesday, and for
-- how long" had no answer (Adrian, 8 Dec 2026: the history must be kept).
--
-- maintenance_log gets one row for every change, written by a trigger on
-- app_settings, so it catches both routes (Ops page and SW Admin ->
-- Platform) and any direct edit. Rows are never updated or deleted, and
-- are kept for good: a handful a month.
--
-- ops_maintenance_log(p_limit) returns the newest rows, for Ops admins
-- and the software administrator only.
-- =====================================================================

set local lock_timeout = '3s';

create table if not exists public.maintenance_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  turned_on   boolean not null,
  window_from timestamptz,
  window_to   timestamptz,
  apps        text[] not null default '{}',
  notice_min  int,
  by_name     text,
  by_employee uuid,
  setting     jsonb not null
);
alter table public.maintenance_log enable row level security;   -- no policy: read through the function below

create or replace function public.maintenance_log_write()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.key = 'maintenance' and (tg_op = 'INSERT' or new.value is distinct from old.value) then
    insert into maintenance_log (turned_on, window_from, window_to, apps, notice_min, by_name, by_employee, setting)
    values (coalesce((new.value->>'on')::boolean, false),
            nullif(new.value->>'from', '')::timestamptz,
            nullif(new.value->>'to', '')::timestamptz,
            coalesce(array(select jsonb_array_elements_text(coalesce(new.value->'apps', '[]'::jsonb))), '{}'),
            nullif(new.value->>'notice_min', '')::int,
            new.value->>'by',
            current_employee_id(),
            new.value);
  end if;
  return new;
end $$;

drop trigger if exists maintenance_log_write on public.app_settings;
create trigger maintenance_log_write
  after insert or update on public.app_settings
  for each row execute function public.maintenance_log_write();

-- The setting as it stands today becomes the first row, dated when it was set.
insert into public.maintenance_log (at, turned_on, window_from, window_to, apps, notice_min, by_name, setting)
select coalesce(nullif(value->>'at', '')::timestamptz, now()),
       coalesce((value->>'on')::boolean, false),
       nullif(value->>'from', '')::timestamptz, nullif(value->>'to', '')::timestamptz,
       coalesce(array(select jsonb_array_elements_text(coalesce(value->'apps', '[]'::jsonb))), '{}'),
       nullif(value->>'notice_min', '')::int, value->>'by', value
from public.app_settings
where key = 'maintenance' and not exists (select 1 from public.maintenance_log);

create or replace function public.ops_maintenance_log(p_limit int default 50)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not (is_ops_admin() or is_sw_admin()) then
    raise exception 'Ops admins only.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('at', l.at, 'on', l.turned_on, 'from', l.window_from, 'to', l.window_to,
                                        'apps', l.apps, 'notice_min', l.notice_min, 'by', l.by_name) order by l.at desc)
    from (select * from maintenance_log order by at desc limit least(greatest(coalesce(p_limit, 50), 1), 500)) l), '[]'::jsonb);
end $$;

revoke all on function public.maintenance_log_write() from public, anon, authenticated;
revoke all on function public.ops_maintenance_log(int) from public, anon;
grant execute on function public.ops_maintenance_log(int) to authenticated;

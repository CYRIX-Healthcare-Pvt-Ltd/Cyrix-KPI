-- =====================================================================
-- Cyrix KPI  ·  0330  ·  Ops: open-table alarm, who holds the connections
--
-- 1. ops_security() also returns open_tables: every table in an
--    API-exposed schema (public) that has row-level security off. Forty
--    such tables sat readable to anyone with the public key from 3 Nov to
--    4 Dec 2026 (closed by 0329) and nothing on the Ops page said so.
--    The page turns any entry here into a red "Needs attention" item.
--
-- 2. ops_conn_history() also returns, for each hour, who held the
--    connections at that hour's busiest sample (role / application,
--    recorded by 0329's ops_conn_take()), so the chart can say which
--    client filled the pool.
-- =====================================================================

set local lock_timeout = '3s';

create or replace function public.ops_security()
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not is_ops_admin() then
    raise exception 'Ops admins only.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'testing_mode', coalesce((select value from app_settings where key = 'testing_mode'), 'null'::jsonb),
    'accounts', (select count(*) from employees where is_active),
    'checked', (select count(*) from ops_pw_check c join employees e on e.id = c.employee_id
                 where e.is_active and c.checked_at > now() - interval '1 day'),
    'default_pw', (select count(*) from ops_pw_check c join employees e on e.id = c.employee_id
                    where e.is_active and c.is_default),
    'must_change', (select count(*) from employees where is_active and must_change_password),
    'last_scan', (select max(checked_at) from ops_pw_check),
    'admins', coalesce((
      select jsonb_agg(jsonb_build_object('code', e.ecode, 'name', e.full_name, 'roles', r.roles,
                                          'default_pw', c.is_default) order by c.is_default desc nulls first, e.ecode)
      from (select employee_id, array_agg(distinct role::text) roles from user_roles group by employee_id) r
      join employees e on e.id = r.employee_id and e.is_active
      left join ops_pw_check c on c.employee_id = e.id), '[]'::jsonb),
    'db_bytes', pg_database_size(current_database()),
    'storage', coalesce((
      select jsonb_agg(jsonb_build_object('bucket', bucket_id, 'files', n, 'bytes', b) order by b desc)
      from (select bucket_id, count(*) n, coalesce(sum((metadata->>'size')::bigint), 0) b
            from storage.objects group by bucket_id) s), '[]'::jsonb),
    'open_tables', coalesce((
      select jsonb_agg(jsonb_build_object('table', c.relname,
                                          'anon', has_table_privilege('anon', c.oid, 'select')) order by c.relname)
      from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity), '[]'::jsonb)
  );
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
                                        'samples', h.n, 'cron_failed', coalesce(f.n, 0), 'who', p.who) order by h.hr)
    from (
      select date_trunc('hour', at) hr, max(used) used, max(active) active, max(max) max, count(*) n
      from ops_conn_sample
      where at > now() - make_interval(hours => least(greatest(p_hours, 1), 336))
      group by 1) h
    left join lateral (
      select s.who from ops_conn_sample s
      where s.at >= h.hr and s.at < h.hr + interval '1 hour'
      order by s.used desc, s.at limit 1) p on true
    left join (
      select date_trunc('hour', start_time) hr, count(*) n
      from cron.job_run_details
      where status <> 'succeeded' and start_time > now() - make_interval(hours => least(greatest(p_hours, 1), 336))
      group by 1) f on f.hr = h.hr), '[]'::jsonb);
end $$;

revoke all on function public.ops_security() from public, anon;
revoke all on function public.ops_conn_history(int) from public, anon;
grant execute on function public.ops_security() to authenticated;
grant execute on function public.ops_conn_history(int) to authenticated;

-- Expert Link live from 10 Dec 2026 (the user, 9 Dec: "from 2mrw in cyra expert link is live").
-- The Expert Link team (function Expert Link) and the line above them see it from that IST day; the tile comes at
-- 00:00 IST on 10 Dec by a one-off job, so nobody sees a tile today that does not open yet.

create or replace function public.cel_open() returns boolean
language sql stable security definer set search_path = public as $$
  select cel_test() or cel_all()
      or ((now() at time zone 'Asia/Kolkata')::date >= date '2026-12-10'
          and (cel_member() or exists (select 1 from employees e where e.function_name = 'Expert Link' and e.is_active
                                         and mt_in_line(e.id, current_employee_id()))));
$$;

-- The team and everyone they report up to, within the reporting line (E605 Sreejith, E1561 Mohandas today).
create or replace function public.cel_grant_tiles() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with recursive team as (
    select e.id, e.reporting_manager_id from employees e where e.function_name = 'Expert Link' and e.is_active
  ), up as (
    select reporting_manager_id as id from team where reporting_manager_id is not null
    union
    select m.reporting_manager_id from employees m join up on m.id = up.id
    where m.reporting_manager_id is not null and m.function_name = 'Expert Link'
  )
  insert into employee_modules (employee_id, module_code, granted_at)
  select id, 'expert', now() from (select id from team union select id from up) x
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.cel_grant_tiles() from public, anon, authenticated;

select cron.schedule('expert-link-live', '30 18 9 12 *',
  $$select public.cel_grant_tiles(); select cron.unschedule('expert-link-live');$$);

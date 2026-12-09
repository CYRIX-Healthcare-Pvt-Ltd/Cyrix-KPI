-- Expert Link live from now, 9 Dec 2026, for the seven in the Expert Link team (the user, 9 Dec: "make it live ...
-- from now"). E1561 still gets the tile at 00:00 IST from 0333's one-off job.
create or replace function public.cel_open() returns boolean
language sql stable security definer set search_path = public as $$
  select cel_test() or cel_all()
      or ((now() at time zone 'Asia/Kolkata')::date >= date '2026-12-09'
          and (cel_member() or exists (select 1 from employees e where e.function_name = 'Expert Link' and e.is_active
                                         and mt_in_line(e.id, current_employee_id()))));
$$;

insert into employee_modules (employee_id, module_code, granted_at)
select e.id, 'expert', now() from employees e
where upper(e.ecode) in ('E1349', 'E1442', 'E1468', 'E1536', 'E605', 'E2011', 'E2032')
on conflict do nothing;

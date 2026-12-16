-- 0353 (16 Dec): CYR IDs suggested from Travel ticket visits (the user: "build it"). A KL engineer (cost centre KLBEMP)
-- with no CYR ID yet, whose claimed tickets are mostly assigned to one CYR ID in TM-KL, is suggested for it. Nothing
-- is filled in: SW Admin presses Accept (ka_cyr_set) or Skip. A CYR ID already linked to somebody else is shown as a
-- clash, never offered.

create table if not exists public.ka_cyr_skip (
  employee_id uuid not null references public.employees(id) on delete cascade,
  cyr text not null,
  by_id uuid references public.employees(id),
  at timestamptz not null default now(),
  primary key (employee_id, cyr)
);
alter table public.ka_cyr_skip enable row level security;
revoke all on public.ka_cyr_skip from anon, authenticated;

create or replace function public.ka_cyr_suggest()
returns table(employee_id uuid, ecode text, name text, cyr text, tickets int, total int, taken_ecode text, taken_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(is_sw_admin(), false) then raise exception 'Only SW Admin sees the suggestions'; end if;
  return query
  with v as (
    select distinct cl.employee_id emp, btrim(t.ticket_no) tk
      from te_tickets t join te_days d on d.id = t.day_id join te_claims cl on cl.id = d.claim_id
      join employees e0 on e0.id = cl.employee_id
     where e0.function_name ilike 'klbemp' and e0.is_active and btrim(t.ticket_no) ~ '^[0-9]{5,7}$'
       and not exists (select 1 from ka_cyr_map x where x.employee_id = cl.employee_id)
  ), m as (
    select v.emp, k.cyr c, count(*)::int n from v join ka_tm k on k.state = 'kl' and k.ticket = v.tk
     where k.cyr is not null group by 1, 2
  ), tot as (select m.emp, sum(m.n)::int s from m group by 1),
  best as (select distinct on (m.emp) m.emp, m.c, m.n, tot.s from m join tot using (emp) order by m.emp, m.n desc)
  select b.emp, e.ecode, e.full_name, b.c, b.n, b.s, te.ecode, te.full_name
    from best b join employees e on e.id = b.emp
    left join ka_cyr_map tm on tm.cyr = b.c left join employees te on te.id = tm.employee_id
   where b.n >= 5 and b.n * 10 >= b.s * 7
     and not exists (select 1 from ka_cyr_skip s where s.employee_id = b.emp and s.cyr = b.c)
   order by (te.id is not null), b.n desc;
end $$;
revoke all on function public.ka_cyr_suggest() from public, anon;
grant execute on function public.ka_cyr_suggest() to authenticated;

create or replace function public.ka_cyr_skip_set(p_employee uuid, p_cyr text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_sw_admin(), false) then raise exception 'Only SW Admin can skip a suggestion'; end if;
  insert into ka_cyr_skip (employee_id, cyr, by_id) values (p_employee, upper(btrim(p_cyr)), current_employee_id())
    on conflict do nothing;
end $$;
revoke all on function public.ka_cyr_skip_set(uuid, text) from public, anon;
grant execute on function public.ka_cyr_skip_set(uuid, text) to authenticated;

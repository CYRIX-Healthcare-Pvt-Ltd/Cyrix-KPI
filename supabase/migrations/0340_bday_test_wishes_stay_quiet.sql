/*
  0340 — Birthdays, two changes (the user, 12 Dec).
  1. While birthdays are test logins only (0339), a test login's wish to a real person (Jijesh, Prabhath on 12 Dec) is
     kept but rings nobody: no bell, no phone. Once birthdays_live() is true every wish rings as before.
  2. "his whole under reportee should go": the birthday person's whole downline, every level, counts as close (the
     09:30 notification and the number on the cake), with their manager and teammates as before.
*/
create or replace function public.birthday_wish(p_to uuid)
returns void
language plpgsql security definer set search_path to 'public'
as $$
declare v employees; t employees; d date := bday_today(); n int;
begin
  select * into v from employees where id = current_employee_id();
  if v.id is null or not v.is_active then raise exception 'Not signed in'; end if;
  if not birthdays_live() and not bday_test(v.ecode) then raise exception 'Not open yet'; end if;
  select * into t from employees where id = p_to and is_active;
  if t.id is null then raise exception 'Not found'; end if;
  if t.id = v.id then raise exception 'That is you'; end if;
  if not exists (select 1 from employee_dob b where b.employee_id = t.id and bday_on(b.dob, d)) then
    raise exception 'Not their birthday today';
  end if;
  insert into birthday_wishes (from_id, to_id, day) values (v.id, t.id, d) on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 and (birthdays_live() or bday_test(t.ecode)) then
    perform push_queue_module(t.id, split_part(v.full_name, ' ', 1) || ' wished you',
      'Happy birthday from ' || v.full_name || '.', '/', 'bdaywish:' || v.id || ':' || t.id, v.id);
  end if;
end $$;
revoke all on function public.birthday_wish(uuid) from public, anon;
grant execute on function public.birthday_wish(uuid) to authenticated;

-- Everybody above me, every level (stops on a loop).
create or replace function public.bday_above(p_id uuid) returns setof uuid
language sql stable security definer set search_path to 'public' as $$
  with recursive up(id, depth) as (
    select reporting_manager_id, 1 from employees where id = p_id and reporting_manager_id is not null
    union
    select e.reporting_manager_id, u.depth + 1 from up u join employees e on e.id = u.id
    where e.reporting_manager_id is not null and u.depth < 20
  ) select distinct id from up where id <> p_id
$$;
revoke all on function public.bday_above(uuid) from public, anon, authenticated;

create or replace function public.portal_birthdays()
returns table(id uuid, full_name text, ecode text, designation text, function_name text, avatar text,
              me boolean, close boolean, same_cc boolean, wished boolean, wishes integer)
language plpgsql stable security definer set search_path to 'public'
as $$
declare v employees; d date := bday_today(); above uuid[];
begin
  select * into v from employees where employees.id = current_employee_id();
  if v.id is null or not v.is_active then return; end if;
  if not birthdays_live() and not bday_test(v.ecode) then return; end if;
  above := array(select bday_above(v.id));
  return query
    select e.id, e.full_name, e.ecode, e.designation, e.function_name, e.avatar,
           e.id = v.id,
           coalesce(e.id <> v.id and (e.id = any(above) or e.reporting_manager_id = v.id
             or (e.reporting_manager_id is not null and e.reporting_manager_id = v.reporting_manager_id)), false),
           coalesce(e.id <> v.id and e.function_name is not null and e.function_name = v.function_name, false),
           exists (select 1 from birthday_wishes w where w.from_id = v.id and w.to_id = e.id and w.day = d),
           case when e.id = v.id then (select count(*)::int from birthday_wishes w where w.to_id = v.id and w.day = d) end
    from employee_dob b join employees e on e.id = b.employee_id
    where e.is_active and bday_on(b.dob, d)
    order by e.full_name;
end $$;
revoke all on function public.portal_birthdays() from public, anon;
grant execute on function public.portal_birthdays() to authenticated;

create or replace function public.birthday_morning()
returns integer
language plpgsql security definer set search_path to 'public'
as $$
declare p record; c record; d date := bday_today(); n int := 0;
begin
  for p in
    select e.* from employee_dob b join employees e on e.id = b.employee_id
    where e.is_active and bday_on(b.dob, d)
  loop
    if birthdays_live() or bday_test(p.ecode) then
      perform push_queue_module(p.id, 'Happy birthday, ' || split_part(p.full_name, ' ', 1),
        'From all of us at Cyrix.', '/', 'bdayself:' || p.id, null);
    end if;
    for c in
      with recursive down(id, depth) as (
        select x.id, 1 from employees x where x.reporting_manager_id = p.id and x.id <> p.id
        union
        select x.id, dn.depth + 1 from down dn join employees x on x.reporting_manager_id = dn.id where dn.depth < 20
      )
      select x.id, x.ecode from employees x
      where x.is_active and x.id <> p.id
        and (x.id = p.reporting_manager_id or x.id in (select id from down)
          or (x.reporting_manager_id is not null and x.reporting_manager_id = p.reporting_manager_id))
    loop
      continue when not birthdays_live() and not bday_test(c.ecode);
      perform push_queue_module(c.id, 'Birthday today',
        'Today is ' || p.full_name || '''s birthday. Send a wish from the Cyrix portal.', '/', 'bday:' || p.id || ':' || c.id, null);
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.birthday_morning() from public, anon, authenticated;

/*
  0339 — Birthdays on the portal home (the user, 12 Dec). Needs 0338 (employee_dob).

  - Test logins only until birthdays_live() says true (the user: "before making live make henry today bday to test").
  - portal_birthdays(): today's birthdays (India time; 29 Feb shows on 28 Feb in other years), active people only, for
    the signed-in person: me, close (my manager, my reportees, those with my manager), same cost centre
    (function_name), whether I wished them, and on my own row the wishes I got. Never the date or the year.
  - birthday_wish(person): once a day per pair, only on the birthday, never oneself; rings the person's bell and
    phone through the 5-minute round (kind 'module', push_queue_module).
  - birthday_wishers(): who wished me today.
  - birthday_morning(): 09:30 India (cron 04:00 UTC): each birthday person's close people get "Today is X's birthday";
    the same cost centre gets no notification (the user: only teammates, manager and reportees).
*/
create table if not exists public.birthday_wishes (
  from_id uuid not null references public.employees(id) on delete cascade,
  to_id uuid not null references public.employees(id) on delete cascade,
  day date not null,
  at timestamptz not null default now(),
  primary key (from_id, to_id, day)
);
alter table public.birthday_wishes enable row level security;
revoke all on public.birthday_wishes from anon, authenticated;

-- Off: test logins only. Turning it on for everybody replaces this with "select true".
create or replace function public.birthdays_live() returns boolean language sql immutable as $$ select false $$;

create or replace function public.bday_test(p_ecode text) returns boolean language sql immutable as $$
  select upper(coalesce(p_ecode, '')) in ('E6666', 'E7777', 'E8888', 'E9999')
$$;

create or replace function public.bday_today() returns date language sql stable as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

-- Whether a date of birth falls on the day: 29 Feb on 28 Feb when the year has none.
create or replace function public.bday_on(p_dob date, p_day date) returns boolean language sql immutable as $$
  select to_char(p_dob, 'MM-DD') = to_char(p_day, 'MM-DD')
      or (to_char(p_dob, 'MM-DD') = '02-29' and to_char(p_day, 'MM-DD') = '02-28'
          and extract(day from (date_trunc('year', p_day) + interval '2 month' - interval '1 day')) = 28)
$$;

create or replace function public.portal_birthdays()
returns table(id uuid, full_name text, ecode text, designation text, function_name text, avatar text,
              me boolean, close boolean, same_cc boolean, wished boolean, wishes integer)
language plpgsql stable security definer set search_path to 'public'
as $$
declare v employees; d date := bday_today();
begin
  select * into v from employees where employees.id = current_employee_id();
  if v.id is null or not v.is_active then return; end if;
  if not birthdays_live() and not bday_test(v.ecode) then return; end if;
  return query
    select e.id, e.full_name, e.ecode, e.designation, e.function_name, e.avatar,
           e.id = v.id,
           coalesce(e.id <> v.id and (e.id = v.reporting_manager_id or e.reporting_manager_id = v.id
             or (e.reporting_manager_id is not null and e.reporting_manager_id = v.reporting_manager_id)), false),
           coalesce(e.id <> v.id and e.function_name is not null and e.function_name = v.function_name, false),
           exists (select 1 from birthday_wishes w where w.from_id = v.id and w.to_id = e.id and w.day = d),
           case when e.id = v.id then (select count(*)::int from birthday_wishes w where w.to_id = v.id and w.day = d) end
    from employee_dob b join employees e on e.id = b.employee_id
    where e.is_active and bday_on(b.dob, d)
    order by e.full_name;
end $$;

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
  if n > 0 then
    perform push_queue_module(t.id, split_part(v.full_name, ' ', 1) || ' wished you',
      'Happy birthday from ' || v.full_name || '.', '/', 'bdaywish:' || v.id || ':' || t.id, v.id);
  end if;
end $$;

create or replace function public.birthday_wishers()
returns table(full_name text, ecode text, designation text, avatar text, at timestamptz)
language sql stable security definer set search_path to 'public'
as $$
  select e.full_name, e.ecode, e.designation, e.avatar, w.at
  from birthday_wishes w join employees e on e.id = w.from_id
  where w.to_id = current_employee_id() and w.day = bday_today()
  order by w.at desc
$$;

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
      select x.id, x.ecode from employees x
      where x.is_active and x.id <> p.id
        and (x.id = p.reporting_manager_id or x.reporting_manager_id = p.id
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

revoke all on function public.portal_birthdays() from public, anon;
revoke all on function public.birthday_wish(uuid) from public, anon;
revoke all on function public.birthday_wishers() from public, anon;
revoke all on function public.birthday_morning() from public, anon, authenticated;
grant execute on function public.portal_birthdays() to authenticated;
grant execute on function public.birthday_wish(uuid) to authenticated;
grant execute on function public.birthday_wishers() to authenticated;

select cron.unschedule('birthday-morning') where exists (select 1 from cron.job where jobname = 'birthday-morning');
select cron.schedule('birthday-morning', '0 4 * * *', 'select public.birthday_morning()');

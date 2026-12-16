/*
  0353 — Birthday add-ons (the user, 16 Dec: "lets add on 1,2,4,3"). Builds on 0338-0342. WRITTEN, NOT APPLIED:
  apply after hours, on the user's OK. The portal only uses these on preview builds until then, and falls back to
  0339's functions when they are missing.

  1. Share card: nothing here; the card is drawn in the browser.
  2. Written wishes: birthday_wishes.message (optional, 280 characters). birthday_wish_note(person, message) wishes with
     a message, or adds/changes the message on today's wish; the bell and phone show the message.
     birthday_wishers2() is birthday_wishers() with the message.
  3. Opt-out: employee_bday_prefs.hidden ("Hide my birthday and work anniversary"). A hidden person still sees their own
     day, but nobody else sees it, nobody can wish them and their people get no 09:30 notification.
     my_bday_prefs() / set_my_bday_hidden(bool). No row rules on the table, so only these functions reach it.
  4. Work anniversaries and new joiners: portal_milestones() from employees.date_of_joining (empty for everybody on
     16 Dec; HR fills it through the employee upload, now with an optional Date_of_Joining column, via
     set_employee_dojs). Anniversary = the joining day, one year or more ago (29 Feb on 28 Feb); new joiner = joined in
     the last 14 days. Same "close" / "same cost centre" flags as portal_birthdays().
*/

-- 2. Written wishes ------------------------------------------------------------------------------------------------
alter table public.birthday_wishes add column if not exists message text
  check (message is null or char_length(message) <= 280);

-- 3. Opt-out -------------------------------------------------------------------------------------------------------
create table if not exists public.employee_bday_prefs (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  hidden boolean not null default false,
  at timestamptz not null default now()
);
alter table public.employee_bday_prefs enable row level security;
revoke all on public.employee_bday_prefs from anon, authenticated;

create or replace function public.bday_hidden(p_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select hidden from employee_bday_prefs where employee_id = p_id), false)
$$;
revoke all on function public.bday_hidden(uuid) from public, anon, authenticated;

create or replace function public.my_bday_prefs() returns table(hidden boolean)
language sql stable security definer set search_path to 'public' as $$
  select bday_hidden(current_employee_id())
$$;

create or replace function public.set_my_bday_hidden(p_hidden boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
declare me uuid := current_employee_id();
begin
  if me is null then raise exception 'Not signed in'; end if;
  insert into employee_bday_prefs (employee_id, hidden, at) values (me, coalesce(p_hidden, false), now())
  on conflict (employee_id) do update set hidden = excluded.hidden, at = excluded.at;
end $$;

-- 0339/0341 portal_birthdays, plus: a hidden person is shown only to themselves.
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
           case when e.id = v.id then (select count(*)::int from birthday_wishes w join employees f on f.id = w.from_id
             where w.to_id = v.id and w.day = d and (bday_test(v.ecode) or not bday_test(f.ecode))) end
    from employee_dob b join employees e on e.id = b.employee_id
    where e.is_active and bday_on(b.dob, d) and (bday_test(v.ecode) or not bday_test(e.ecode))
      and (e.id = v.id or not bday_hidden(e.id))
    order by e.full_name;
end $$;
revoke all on function public.portal_birthdays() from public, anon;
grant execute on function public.portal_birthdays() to authenticated;

-- 0341 birthday_morning, plus: nobody is told about a hidden person's day (they still get their own greeting).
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
    continue when bday_hidden(p.id);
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
      continue when (not birthdays_live() or bday_test(p.ecode)) and not bday_test(c.ecode);
      perform push_queue_module(c.id, 'Birthday today',
        'Today is ' || p.full_name || '''s birthday. Send a wish from the Cyrix portal.', '/', 'bday:' || p.id || ':' || c.id, null);
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.birthday_morning() from public, anon, authenticated;

-- A wish with an optional message. The same checks as birthday_wish(), plus the opt-out. A second call on the same
-- day changes the message and rings nothing.
create or replace function public.birthday_wish_note(p_to uuid, p_message text default null)
returns void
language plpgsql security definer set search_path to 'public'
as $$
declare v employees; t employees; d date := bday_today();
        msg text := nullif(left(btrim(coalesce(p_message, '')), 280), '');
begin
  select * into v from employees where id = current_employee_id();
  if v.id is null or not v.is_active then raise exception 'Not signed in'; end if;
  if not birthdays_live() and not bday_test(v.ecode) then raise exception 'Not open yet'; end if;
  select * into t from employees where id = p_to and is_active;
  if t.id is null or (bday_hidden(t.id) and t.id <> v.id) then raise exception 'Not found'; end if;
  if t.id = v.id then raise exception 'That is you'; end if;
  if not exists (select 1 from employee_dob b where b.employee_id = t.id and bday_on(b.dob, d)) then
    raise exception 'Not their birthday today';
  end if;
  insert into birthday_wishes (from_id, to_id, day, message) values (v.id, t.id, d, msg)
  on conflict (from_id, to_id, day) do update set message = coalesce(excluded.message, birthday_wishes.message);
  -- xmax = 0 is a fresh insert; an update (message changed) rings nobody.
  if exists (select 1 from birthday_wishes w where w.from_id = v.id and w.to_id = t.id and w.day = d and w.xmax = 0)
     and (birthdays_live() or bday_test(t.ecode)) and (not bday_test(v.ecode) or bday_test(t.ecode)) then
    perform push_queue_module(t.id, split_part(v.full_name, ' ', 1) || ' wished you',
      coalesce(msg, 'Happy birthday from ' || v.full_name || '.'), '/', 'bdaywish:' || v.id || ':' || t.id, v.id);
  end if;
end $$;
revoke all on function public.birthday_wish_note(uuid, text) from public, anon;
grant execute on function public.birthday_wish_note(uuid, text) to authenticated;

-- Keep the old one-tap wish honouring the opt-out too.
create or replace function public.birthday_wish(p_to uuid) returns void
language sql security definer set search_path to 'public' as $$ select public.birthday_wish_note(p_to, null) $$;
revoke all on function public.birthday_wish(uuid) from public, anon;
grant execute on function public.birthday_wish(uuid) to authenticated;

create or replace function public.birthday_wishers2()
returns table(full_name text, ecode text, designation text, avatar text, at timestamptz, message text)
language sql stable security definer set search_path to 'public'
as $$
  select e.full_name, e.ecode, e.designation, e.avatar, w.at, w.message
  from birthday_wishes w join employees e on e.id = w.from_id
  where w.to_id = current_employee_id() and w.day = bday_today()
    and (bday_test((select ecode from employees where id = current_employee_id())) or not bday_test(e.ecode))
  order by w.at desc
$$;
revoke all on function public.birthday_wishers2() from public, anon;
grant execute on function public.birthday_wishers2() to authenticated;

-- 4. Work anniversaries and new joiners -------------------------------------------------------------------------
create or replace function public.set_employee_dojs(p_rows jsonb)
returns integer
language plpgsql security definer set search_path to 'public'
as $$
declare n integer;
begin
  if not (public.is_hr_admin() or public.is_sw_admin()) then
    raise exception 'Only HR or SW Admin can set dates of joining';
  end if;
  with src as (
    select distinct on (upper(trim(x->>'ecode'))) upper(trim(x->>'ecode')) ecode, (x->>'doj')::date doj
    from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x
    where nullif(trim(x->>'doj'), '') is not null and nullif(trim(x->>'ecode'), '') is not null
  ), up as (
    update employees e set date_of_joining = s.doj
    from src s where upper(e.ecode) = s.ecode and e.date_of_joining is distinct from s.doj
    returning 1
  )
  select count(*) into n from up;
  return n;
end $$;
revoke all on function public.set_employee_dojs(jsonb) from public, anon;
grant execute on function public.set_employee_dojs(jsonb) to authenticated;

create or replace function public.portal_milestones()
returns table(id uuid, full_name text, ecode text, designation text, function_name text, avatar text,
              kind text, years integer, me boolean, close boolean, same_cc boolean)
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
           case when bday_on(e.date_of_joining, d) and e.date_of_joining <= d - interval '1 year' then 'anniversary' else 'joiner' end,
           case when bday_on(e.date_of_joining, d) and e.date_of_joining <= d - interval '1 year'
                then extract(year from age(d, e.date_of_joining))::int else 0 end,
           e.id = v.id,
           coalesce(e.id <> v.id and (e.id = any(above) or e.reporting_manager_id = v.id
             or (e.reporting_manager_id is not null and e.reporting_manager_id = v.reporting_manager_id)), false),
           coalesce(e.id <> v.id and e.function_name is not null and e.function_name = v.function_name, false)
    from employees e
    where e.is_active and e.date_of_joining is not null
      and ((bday_on(e.date_of_joining, d) and e.date_of_joining <= d - interval '1 year')
           or e.date_of_joining between d - 13 and d)
      and (bday_test(v.ecode) or not bday_test(e.ecode))
      and (e.id = v.id or not bday_hidden(e.id))
    order by 7, 8 desc, e.full_name;
end $$;
revoke all on function public.portal_milestones() from public, anon;
grant execute on function public.portal_milestones() to authenticated;

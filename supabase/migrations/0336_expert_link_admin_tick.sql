-- Expert Link: Admin is a tick box on top of the role (the user, 9 Dec: "admin should be check box"). The role stays
-- Engineer, Manager or Observer; the Admin tick adds seeing every complaint and deleting. Test logins are Manager + Admin.
create table if not exists cel_admins (
  employee_id uuid primary key references employees(id) on delete cascade,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references employees(id)
);
alter table cel_admins enable row level security;   -- no policies: through the functions only

-- A role set to Admin before becomes the tick (with the automatic role underneath).
insert into cel_admins (employee_id, updated_at, updated_by)
select employee_id, updated_at, updated_by from cel_roles where role = 'admin' on conflict do nothing;
delete from cel_roles where role = 'admin';
alter table cel_roles drop constraint if exists cel_roles_role_check;
alter table cel_roles add constraint cel_roles_role_check check (role in ('engineer', 'manager', 'observer'));

create or replace function public.cel_auto_role(p_emp uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from employees where id = p_emp and upper(ecode) in ('E9999', 'E8888', 'E6666')) then 'manager'
    when exists (select 1 from employees x where x.function_name = 'Expert Link' and x.is_active and x.id <> p_emp
                 and mt_in_line(x.id, p_emp)) then 'manager'
    when exists (select 1 from employees where id = p_emp and is_active and function_name = 'Expert Link') then 'engineer'
  end;
$$;

create or replace function public.cel_admin(p_emp uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from cel_admins where employee_id = coalesce(p_emp, current_employee_id()))
      or exists (select 1 from employees where id = coalesce(p_emp, current_employee_id()) and upper(ecode) in ('E9999', 'E8888', 'E6666'));
$$;

create or replace function public.cel_open() returns boolean
language sql stable security definer set search_path = public as $$
  select cel_test() or cel_all()
      or ((now() at time zone 'Asia/Kolkata')::date >= date '2026-12-09' and (cel_role() is not null or cel_admin()));
$$;

create or replace function public.cel_sees(p_emp uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select cel_open() and (cel_all() or cel_admin() or cel_role() = 'observer' or p_emp = current_employee_id()
                         or (cel_role() = 'manager' and mt_in_line(p_emp, current_employee_id())));
$$;

create or replace function public.cel_me() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not cel_open() then null else (
    select jsonb_build_object(
      'role', coalesce(cel_role(), case when cel_admin() then 'admin' else 'observer' end),
      'admin', cel_all() or cel_admin(),
      'add', cel_member(),
      'team', cel_all() or cel_admin() or cel_role() in ('manager', 'observer'),
      'all', cel_all() or cel_admin() or cel_role() = 'observer',
      'delete', cel_all() or cel_admin(),
      'name', e.full_name, 'ecode', e.ecode)
    from employees e where e.id = current_employee_id()) end;
$$;

create or replace function public.cel_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r cel_entries;
begin
  select * into r from cel_entries where id = p_id;
  if not found or not cel_sees(r.employee_id) then raise exception 'Complaint not found.'; end if;
  if not (cel_all() or cel_admin()) then raise exception 'Only an Expert Link admin deletes a complaint.'; end if;
  delete from cel_entries where id = p_id;
end $$;

-- cel_list: "sees every complaint" now reads the tick.
do $$
declare f text := pg_get_functiondef('public.cel_list(date, date)'::regprocedure); g text;
begin
  g := replace(f, $x$(cel_all() or cel_role() in ('admin', 'observer'))$x$, $x$(cel_all() or cel_admin() or cel_role() = 'observer')$x$);
  if g = f then raise exception 'cel_list is not as expected; nothing changed'; end if;
  execute g;
end $$;

create or replace function public.cel_access_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_sw_admin() then raise exception 'Only the software administrator can see Expert Link access.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'employee_id', e.id, 'ecode', e.ecode, 'full_name', e.full_name, 'designation', e.designation,
      'function_name', e.function_name, 'set', r.role, 'auto', cel_auto_role(e.id), 'role', coalesce(r.role, cel_auto_role(e.id)),
      'admin', cel_admin(e.id), 'admin_fixed', upper(e.ecode) in ('E9999', 'E8888', 'E6666'),
      'tile', exists (select 1 from employee_modules m where m.employee_id = e.id and m.module_code = 'expert'),
      'updated_at', greatest(r.updated_at, a.updated_at),
      'updated_by_name', case when a.updated_at > coalesce(r.updated_at, '-infinity') then ua.full_name else u.full_name end,
      'updated_by_ecode', case when a.updated_at > coalesce(r.updated_at, '-infinity') then ua.ecode else u.ecode end)
      order by e.full_name)
    from employees e
    left join cel_roles r on r.employee_id = e.id
    left join employees u on u.id = r.updated_by
    left join cel_admins a on a.employee_id = e.id
    left join employees ua on ua.id = a.updated_by
    where e.is_active and (r.employee_id is not null or a.employee_id is not null
       or exists (select 1 from employee_modules m where m.employee_id = e.id and m.module_code = 'expert'))
  ), '[]'::jsonb);
end $$;

create or replace function public.set_cel_role(p_ecode text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare emp uuid;
begin
  if not is_sw_admin() then raise exception 'Only the software administrator can change Expert Link access.'; end if;
  select id into emp from employees where upper(ecode) = upper(btrim(p_ecode)) and is_active;
  if emp is null then raise exception 'No active employee %.', upper(btrim(p_ecode)); end if;
  if p_role is null then
    delete from cel_roles where employee_id = emp;
  else
    if p_role not in ('engineer', 'manager', 'observer') then raise exception 'Pick a role.'; end if;
    insert into cel_roles (employee_id, role, updated_at, updated_by) values (emp, p_role, now(), current_employee_id())
    on conflict (employee_id) do update set role = excluded.role, updated_at = now(), updated_by = excluded.updated_by;
  end if;
  insert into employee_modules (employee_id, module_code, granted_at) values (emp, 'expert', now()) on conflict do nothing;
end $$;

create or replace function public.set_cel_admin(p_ecode text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare emp uuid;
begin
  if not is_sw_admin() then raise exception 'Only the software administrator can change Expert Link access.'; end if;
  select id into emp from employees where upper(ecode) = upper(btrim(p_ecode)) and is_active;
  if emp is null then raise exception 'No active employee %.', upper(btrim(p_ecode)); end if;
  if p_on then
    insert into cel_admins (employee_id, updated_at, updated_by) values (emp, now(), current_employee_id())
    on conflict (employee_id) do update set updated_at = now(), updated_by = excluded.updated_by;
    insert into employee_modules (employee_id, module_code, granted_at) values (emp, 'expert', now()) on conflict do nothing;
  else
    delete from cel_admins where employee_id = emp;
  end if;
end $$;

revoke all on function public.cel_admin(uuid), public.set_cel_admin(text, boolean) from public, anon;
grant execute on function public.cel_admin(uuid), public.set_cel_admin(text, boolean) to authenticated, service_role;

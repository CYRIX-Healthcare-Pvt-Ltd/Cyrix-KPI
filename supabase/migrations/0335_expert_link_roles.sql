-- Expert Link roles (the user, 9 Dec: "in this expert link tab, ie observer, admin, eng, manager, so admin can only
-- delete tickets"). SW Admin → Expert Link sets each person's role; with none set, it follows the organisation:
-- someone with Expert Link staff below them is a Manager, Expert Link staff are Engineers, the test logins Admin.
--   Engineer  adds complaints, sees and edits their own
--   Manager   adds, and sees everyone below them in the reporting line
--   Observer  sees every complaint, read only
--   Admin     sees every complaint and is the only one who deletes (SW Admin too)
create table if not exists cel_roles (
  employee_id uuid primary key references employees(id) on delete cascade,
  role        text not null check (role in ('engineer', 'manager', 'observer', 'admin')),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references employees(id)
);
alter table cel_roles enable row level security;   -- no policies: through the functions only

create or replace function public.cel_auto_role(p_emp uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from employees where id = p_emp and upper(ecode) in ('E9999', 'E8888', 'E6666')) then 'admin'
    when exists (select 1 from employees x where x.function_name = 'Expert Link' and x.is_active and x.id <> p_emp
                 and mt_in_line(x.id, p_emp)) then 'manager'
    when exists (select 1 from employees where id = p_emp and is_active and function_name = 'Expert Link') then 'engineer'
  end;
$$;

create or replace function public.cel_role(p_emp uuid default null) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from cel_roles where employee_id = coalesce(p_emp, current_employee_id())),
                  cel_auto_role(coalesce(p_emp, current_employee_id())));
$$;

-- "May add complaints": Engineers and Managers.
create or replace function public.cel_member(p_emp uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(cel_role(p_emp) in ('engineer', 'manager'), false);
$$;

create or replace function public.cel_open() returns boolean
language sql stable security definer set search_path = public as $$
  select cel_test() or cel_all()
      or ((now() at time zone 'Asia/Kolkata')::date >= date '2026-12-09' and cel_role() is not null);
$$;

create or replace function public.cel_sees(p_emp uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select cel_open() and (cel_all() or cel_role() in ('admin', 'observer') or p_emp = current_employee_id()
                         or (cel_role() = 'manager' and mt_in_line(p_emp, current_employee_id())));
$$;

create or replace function public.cel_me() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not cel_open() then null else (
    select jsonb_build_object(
      'role', coalesce(cel_role(), 'admin'),
      'add', cel_member(),
      'team', cel_all() or cel_role() in ('manager', 'observer', 'admin'),
      'all', cel_all() or cel_role() in ('observer', 'admin'),
      'delete', cel_all() or cel_role() = 'admin',
      'name', e.full_name, 'ecode', e.ecode)
    from employees e where e.id = current_employee_id()) end;
$$;

create or replace function public.cel_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r cel_entries;
begin
  select * into r from cel_entries where id = p_id;
  if not found or not cel_sees(r.employee_id) then raise exception 'Complaint not found.'; end if;
  if not (cel_all() or cel_role() = 'admin') then raise exception 'Only an Expert Link admin deletes a complaint.'; end if;
  delete from cel_entries where id = p_id;
end $$;

create or replace function public.cel_list(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  -- Who may be seen is worked out once (everybody below me in the line), not per complaint.
  with recursive who as (
    select current_employee_id() as me, cel_open() as ok, (cel_all() or cel_role() in ('admin', 'observer')) as every,
           cel_role() = 'manager' as mgr
  ),
  down as (
    select e.id from employees e, who where who.mgr and e.reporting_manager_id = who.me
    union
    select e.id from employees e join down d on e.reporting_manager_id = d.id
  ),
  seen as (
    select c.*, count(*) over (partition by upper(btrim(c.barcode)) order by c.id) as repeated, cel_ticket_key(c.ticket_no) as tkey
    from cel_entries c
  ),
  mine as (
    select s.* from seen s, who
    where who.ok and (who.every or s.employee_id = who.me or s.employee_id in (select id from down))
      and (p_from is null or (s.logged_at at time zone 'Asia/Kolkata')::date >= p_from)
      and (p_to is null or (s.logged_at at time zone 'Asia/Kolkata')::date <= p_to)
  ),
  rl as (
    select cel_ticket_key(t.source_ticket_no) as tkey,
           jsonb_agg(jsonb_build_object('code', t.code, 'status', t.status, 'spare', t.spare_name) order by t.created_at desc) as list
    from revive_tickets t
    where cel_ticket_key(t.source_ticket_no) in (select tkey from mine where tkey <> '')
    group by 1
  ),
  pi as (
    select i.project, i.key as tkey, jsonb_agg(jsonb_build_object('no', i.pi_no, 'status', i.status) order by i.seen desc) as list
    from cel_pi_index() i
    where i.key in (select tkey from mine where tkey <> '')
    group by 1, 2
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'cel_no', s.cel_no, 'employee_id', s.employee_id, 'ecode', s.ecode,
      'name', coalesce(e.full_name, s.name), 'mode', s.mode, 'logged_at', s.logged_at, 'call_mode', s.call_mode,
      'project', s.project, 'barcode', s.barcode, 'ticket_no', s.ticket_no, 'customer', s.customer,
      'equipment', s.equipment, 'manufacturer', s.manufacturer, 'model', s.model, 'complaint', s.complaint,
      'contact_name', s.contact_name, 'contact_no', s.contact_no, 'status', s.status, 'follow_up', s.follow_up,
      'remarks', s.remarks, 'completed_on', s.completed_on, 'cel_remark', s.cel_remark, 'closed_by', s.closed_by,
      'repeated', case when btrim(coalesce(s.barcode, '')) !~ '[1-9]' then 1 else s.repeated end,  -- "0", "NA": no barcode
      'mine', s.employee_id = current_employee_id(),
      'field', case
        when s.project in ('Andhra Pradesh', 'Care 360') and s.field_at is not null then
          jsonb_build_object('status', s.field_status, 'closed', s.field_closed, 'closed_on', s.field_closed_on, 'live', true, 'at', s.field_at)
        when f.key is not null then jsonb_build_object('status', f.status, 'closed', f.closed, 'closed_on', f.closed_on, 'live', false) end,
      'rl', rl.list, 'pi', pi.list)
    order by s.logged_at desc, s.id desc), '[]'::jsonb)
  from mine s
  left join employees e on e.id = s.employee_id
  left join lateral (select t.* from cel_ticket_index t
                     where s.tkey <> '' and t.key = s.tkey and cel_project_of(t.state) = s.project
                     order by t.logged_on desc nulls last limit 1) f on true
  left join rl on rl.tkey = s.tkey and s.tkey <> ''
  left join pi on pi.tkey = s.tkey and pi.project = s.project and s.tkey <> '';
$$;

-- SW Admin → Expert Link: everybody with the tile or a role, their role (set or automatic).
create or replace function public.cel_access_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_sw_admin() then raise exception 'Only the software administrator can see Expert Link access.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'employee_id', e.id, 'ecode', e.ecode, 'full_name', e.full_name, 'designation', e.designation,
      'function_name', e.function_name, 'set', r.role, 'auto', cel_auto_role(e.id), 'role', coalesce(r.role, cel_auto_role(e.id)),
      'tile', exists (select 1 from employee_modules m where m.employee_id = e.id and m.module_code = 'expert'),
      'updated_at', r.updated_at, 'updated_by_name', u.full_name, 'updated_by_ecode', u.ecode)
      order by e.full_name)
    from employees e
    left join cel_roles r on r.employee_id = e.id
    left join employees u on u.id = r.updated_by
    where e.is_active and (r.employee_id is not null
       or exists (select 1 from employee_modules m where m.employee_id = e.id and m.module_code = 'expert'))
  ), '[]'::jsonb);
end $$;

-- Set a role (and give the tile); null puts the person back on the automatic role.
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
    if p_role not in ('engineer', 'manager', 'observer', 'admin') then raise exception 'Pick a role.'; end if;
    insert into cel_roles (employee_id, role, updated_at, updated_by) values (emp, p_role, now(), current_employee_id())
    on conflict (employee_id) do update set role = excluded.role, updated_at = now(), updated_by = excluded.updated_by;
  end if;
  insert into employee_modules (employee_id, module_code, granted_at) values (emp, 'expert', now()) on conflict do nothing;
end $$;

revoke all on function public.cel_auto_role(uuid), public.cel_role(uuid), public.cel_access_list(), public.set_cel_role(text, text) from public, anon;
grant execute on function public.cel_role(uuid), public.cel_access_list(), public.set_cel_role(text, text) to authenticated, service_role;
grant execute on function public.cel_auto_role(uuid) to service_role;

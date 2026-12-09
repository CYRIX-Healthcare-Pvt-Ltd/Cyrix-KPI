-- 0332 (9 Dec): Expert Link — the Google "CEL" complaint log (Complaint Management System) as its own portal tile,
-- app.cyrix.in/expert (the user: "this is new module ... Expert Link", own tile on the portal).
--
-- Who:
--   * adds complaints: the Expert Link team (employees.function_name = 'Expert Link'), and the test logins;
--   * sees: their own complaints (test logins and SW Admin: all), and everybody's below them in the reporting line (the user: "their reporting
--     managers"), so Sreejith Mohanan Nair (E605) sees his six and MOHANDAS N (E1561) sees all seven; SW Admin all.
--   * a manager (somebody with complaints below them) also gets the engineer filter, Excel and Delete, as in the old app.
-- Old app rules kept: required Mode, Call Receiving Mode, Project, Barcode, Customer, Complaint, CEL Remark; CEL
-- Remark "Trouble shooting done & Closed" closes it and needs Closed By, with today as its completed date when sent
-- closed; an edit that closes needs a completed date between the complaint date and today; a closed complaint
-- cannot be edited; Repeated = complaints with the same barcode up to this one; TAT = days to completion (or today).
-- Test logins only until a go-live date is set in cel_open().

-- The tile -----------------------------------------------------------------------------------------------------
insert into app_modules (code, name, description, path, icon, sort_order, is_active)
values ('expert', 'Expert Link', 'Complaints taken by Expert Link, from the call to the fix.', '/expert', 'Headset', 85, true)
on conflict (code) do nothing;

insert into employee_modules (employee_id, module_code)
select id, 'expert' from employees where upper(ecode) in ('E9999', 'E8888', 'E6666')
on conflict do nothing;

-- The complaints -----------------------------------------------------------------------------------------------
create sequence if not exists cel_no_seq;

create table if not exists cel_entries (
  id            bigint generated always as identity primary key,
  cel_no        text not null unique,
  employee_id   uuid references employees(id),
  ecode         text,
  name          text,
  mode          text,
  logged_at     timestamptz not null default now(),
  call_mode     text,
  project       text,
  barcode       text,
  ticket_no     text,
  customer      text,
  equipment     text,
  manufacturer  text,
  model         text,
  complaint     text,
  contact_name  text,
  contact_no    text,
  status        text not null default 'Open' check (status in ('Open', 'Closed')),
  follow_up     text,
  remarks       text,
  completed_on  date,
  cel_remark    text,
  closed_by     text,
  source        text not null default 'app' check (source in ('app', 'sheet')),
  imported_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);
alter table cel_entries enable row level security;   -- no policies: read and written through the functions below
create index if not exists cel_entries_emp on cel_entries (employee_id);
create index if not exists cel_entries_barcode on cel_entries (upper(btrim(barcode)));
create index if not exists cel_entries_logged on cel_entries (logged_at);

-- Who ----------------------------------------------------------------------------------------------------------
create or replace function public.cel_test() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees where id = current_employee_id() and upper(ecode) in ('E9999', 'E8888', 'E6666'));
$$;

create or replace function public.cel_member(p_emp uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees where id = coalesce(p_emp, current_employee_id()) and is_active and function_name = 'Expert Link');
$$;

create or replace function public.cel_all() returns boolean
language sql stable security definer set search_path = public as $$
  select is_sw_admin();
$$;

-- Open to the test logins now; to everybody else from the go-live date (none yet).
create or replace function public.cel_open() returns boolean
language sql stable security definer set search_path = public as $$
  select cel_test() or cel_all()
      or ((now() at time zone 'Asia/Kolkata')::date >= date '2099-01-01'
          and (cel_member() or exists (select 1 from employees e where e.function_name = 'Expert Link' and e.is_active
                                         and mt_in_line(e.id, current_employee_id()))));
$$;

create or replace function public.cel_sees(p_emp uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select cel_open() and (cel_all() or cel_test() or p_emp = current_employee_id() or mt_in_line(p_emp, current_employee_id()));
$$;

-- {add, team, all, name, ecode} or null when the module is not open to this person.
create or replace function public.cel_me() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not cel_open() then null else (
    select jsonb_build_object(
      'add', cel_member() or cel_test(),
      'team', cel_all() or cel_test()
              or exists (select 1 from employees x where x.function_name = 'Expert Link' and x.is_active and mt_in_line(x.id, e.id))
              or exists (select 1 from cel_entries c where c.employee_id <> e.id and mt_in_line(c.employee_id, e.id)),
      'all', cel_all(),
      'name', e.full_name, 'ecode', e.ecode)
    from employees e where e.id = current_employee_id()) end;
$$;

-- Complaints this person sees, logged in the period (null From/To = all time), newest first.
create or replace function public.cel_list(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with seen as (
    select c.*, count(*) over (partition by upper(btrim(c.barcode)) order by c.id) as repeated
    from cel_entries c
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'cel_no', s.cel_no, 'employee_id', s.employee_id, 'ecode', s.ecode,
      'name', coalesce(e.full_name, s.name), 'mode', s.mode, 'logged_at', s.logged_at, 'call_mode', s.call_mode,
      'project', s.project, 'barcode', s.barcode, 'ticket_no', s.ticket_no, 'customer', s.customer,
      'equipment', s.equipment, 'manufacturer', s.manufacturer, 'model', s.model, 'complaint', s.complaint,
      'contact_name', s.contact_name, 'contact_no', s.contact_no, 'status', s.status, 'follow_up', s.follow_up,
      'remarks', s.remarks, 'completed_on', s.completed_on, 'cel_remark', s.cel_remark, 'closed_by', s.closed_by,
      'repeated', case when btrim(coalesce(s.barcode, '')) !~ '[1-9]' then 1 else s.repeated end,  -- "0", "NA": no barcode
      'mine', s.employee_id = current_employee_id())
    order by s.logged_at desc, s.id desc), '[]'::jsonb)
  from seen s left join employees e on e.id = s.employee_id
  where cel_sees(s.employee_id)
    and (p_from is null or (s.logged_at at time zone 'Asia/Kolkata')::date >= p_from)
    and (p_to is null or (s.logged_at at time zone 'Asia/Kolkata')::date <= p_to);
$$;

create or replace function public.cel_need(p jsonb, k text, what text) returns text
language plpgsql immutable as $$
begin
  if nullif(btrim(coalesce(p->>k, '')), '') is null then raise exception 'Fill %.', what; end if;
  return btrim(p->>k);
end $$;

-- New (p_id null) or an edit of one's own open complaint. Returns the CEL number.
create or replace function public.cel_save(p_id bigint, p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := current_employee_id(); r cel_entries; closed boolean; done date; no text;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not cel_open() then raise exception 'Expert Link is not open for you.'; end if;
  closed := btrim(coalesce(p->>'cel_remark', '')) = 'Trouble shooting done & Closed';
  if p_id is null then
    if not (cel_member() or cel_test()) then raise exception 'Only the Expert Link team adds complaints.'; end if;
    perform cel_need(p, 'mode', 'Mode'); perform cel_need(p, 'call_mode', 'Call Receiving Mode');
    perform cel_need(p, 'project', 'Project'); perform cel_need(p, 'barcode', 'Barcode');
    perform cel_need(p, 'customer', 'Customer'); perform cel_need(p, 'equipment', 'Equipment Name');
    perform cel_need(p, 'complaint', 'Complaint'); perform cel_need(p, 'cel_remark', 'CEL Remark');
    if closed then perform cel_need(p, 'closed_by', 'Closed By'); end if;
    no := case when cel_test() then 'TEST-' else 'CEL-' end || nextval('cel_no_seq');
    insert into cel_entries (cel_no, employee_id, ecode, name, mode, call_mode, project, barcode, ticket_no, customer,
      equipment, manufacturer, model, complaint, contact_name, contact_no, status, follow_up, remarks, completed_on,
      cel_remark, closed_by, updated_by)
    select no, e.id, e.ecode, e.full_name, btrim(p->>'mode'), btrim(p->>'call_mode'), btrim(p->>'project'),
      btrim(p->>'barcode'), nullif(btrim(p->>'ticket_no'), ''), btrim(p->>'customer'), btrim(p->>'equipment'),
      nullif(btrim(p->>'manufacturer'), ''), nullif(btrim(p->>'model'), ''), btrim(p->>'complaint'),
      nullif(btrim(p->>'contact_name'), ''), nullif(btrim(p->>'contact_no'), ''),
      case when closed then 'Closed' else 'Open' end, nullif(btrim(p->>'follow_up'), ''), nullif(btrim(p->>'remarks'), ''),
      case when closed then today end, btrim(p->>'cel_remark'), case when closed then btrim(p->>'closed_by') end, me
    from employees e where e.id = me;
    return no;
  end if;

  select * into r from cel_entries where id = p_id for update;
  if not found or not cel_sees(r.employee_id) then raise exception 'Complaint not found.'; end if;
  if r.employee_id is distinct from me then raise exception 'Only % can edit %.', coalesce(r.name, 'its engineer'), r.cel_no; end if;
  if r.status = 'Closed' then raise exception 'This ticket is completed and cannot be edited.'; end if;
  perform cel_need(p, 'mode', 'Mode'); perform cel_need(p, 'call_mode', 'Call Receiving Mode');
  perform cel_need(p, 'project', 'Project'); perform cel_need(p, 'barcode', 'Barcode');
  perform cel_need(p, 'customer', 'Customer'); perform cel_need(p, 'complaint', 'Complaint');
  perform cel_need(p, 'cel_remark', 'CEL Remark');
  if closed then
    done := nullif(p->>'completed_on', '')::date;
    if done is null then raise exception 'Completion Date is required when marking as Trouble shooting done & Closed.'; end if;
    if nullif(btrim(coalesce(p->>'closed_by', '')), '') is null then raise exception 'Closed By is required when marking as Trouble shooting done & Closed.'; end if;
    if done < (r.logged_at at time zone 'Asia/Kolkata')::date then
      raise exception 'Completed Date cannot be before the complaint date (%).', to_char(r.logged_at at time zone 'Asia/Kolkata', 'DD/MM/YYYY');
    end if;
    if done > today then raise exception 'Completed Date cannot be after today.'; end if;
  end if;
  update cel_entries set mode = btrim(p->>'mode'), call_mode = btrim(p->>'call_mode'), project = btrim(p->>'project'),
    barcode = btrim(p->>'barcode'), ticket_no = nullif(btrim(p->>'ticket_no'), ''), customer = btrim(p->>'customer'),
    equipment = nullif(btrim(p->>'equipment'), ''), manufacturer = nullif(btrim(p->>'manufacturer'), ''),
    model = nullif(btrim(p->>'model'), ''), complaint = btrim(p->>'complaint'),
    contact_name = nullif(btrim(p->>'contact_name'), ''), contact_no = nullif(btrim(p->>'contact_no'), ''),
    follow_up = nullif(btrim(p->>'follow_up'), ''), remarks = nullif(btrim(p->>'remarks'), ''),
    cel_remark = btrim(p->>'cel_remark'), status = case when closed then 'Closed' else 'Open' end,
    completed_on = case when closed then done end, closed_by = case when closed then btrim(p->>'closed_by') end,
    updated_at = now(), updated_by = me
  where id = p_id;
  return r.cel_no;
end $$;

-- A manager (or SW Admin) deletes a complaint below them, as the old app's manager Delete.
create or replace function public.cel_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r cel_entries;
begin
  select * into r from cel_entries where id = p_id;
  if not found or not cel_sees(r.employee_id) then raise exception 'Complaint not found.'; end if;
  if not (cel_all() or cel_test() or mt_in_line(r.employee_id, current_employee_id())) then
    raise exception 'Only a manager deletes a complaint.';
  end if;
  delete from cel_entries where id = p_id;
end $$;

revoke all on function public.cel_test(), public.cel_member(uuid), public.cel_all(), public.cel_open(), public.cel_sees(uuid),
  public.cel_me(), public.cel_list(date, date), public.cel_save(bigint, jsonb), public.cel_delete(bigint) from public, anon;
grant execute on function public.cel_test(), public.cel_member(uuid), public.cel_all(), public.cel_open(), public.cel_sees(uuid),
  public.cel_me(), public.cel_list(date, date), public.cel_save(bigint, jsonb), public.cel_delete(bigint) to authenticated, service_role;
revoke all on function public.cel_need(jsonb, text, text) from public, anon;
grant execute on function public.cel_need(jsonb, text, text) to authenticated, service_role;

-- Ticket look-up (the user, 9 Dec: "if ticket id is typed all data should auto fill it"; "ap now live, rest upload").
-- AP comes live from BEMP (bemp-ticket, from 'expert'). Every other contract comes from its latest BEMMP tracker
-- upload: when an upload is published, the BEMMP app puts the last 12 months' tickets here (cel_ticket_put).
-- key = the ticket's letters + its number without leading zeros, so "PMPT_000023", "pmpt23" and "PMPT23" meet.
create table if not exists cel_ticket_index (
  state      text not null,
  key        text not null,
  ticket     text not null,
  barcode    text,
  hospital   text,
  district   text,
  equipment  text,
  make       text,
  model      text,
  logged_on  date,
  status     text,
  closed     boolean not null default false,
  closed_on  date,
  primary key (state, key)
);
alter table cel_ticket_index enable row level security;   -- no policies: through the functions only
create index if not exists cel_ticket_index_key on cel_ticket_index (key);

-- "0", "NA", "Unregistered" and the like are no ticket: a key needs a number (3 digits or more unless it starts AP, PMPT or MPT) (the user, 9 Dec: Revive
-- Lab and PI showed on complaints with no ticket).
create or replace function public.cel_ticket_key(p text) returns text
language sql immutable as $$
  select case when ltrim(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), '0') = ''
              or (coalesce(p, '') !~* '^\s*(ap|pmpt|mpt)' and length(ltrim(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), '0')) < 3) then ''
    else upper(regexp_replace(coalesce(p, ''), '[^A-Za-z]', '', 'g')) || ltrim(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), '0') end;
$$;

-- The BEMMP project a tracker contract belongs to, as the complaint form names it.
create or replace function public.cel_project_of(p_state text) returns text
language sql immutable as $$
  select case p_state when 'kl' then 'Kerala' when 'ap' then 'Andhra Pradesh' when 'up' then 'Uttar Pradesh'
                      when 'rj' then 'Rajasthan' when 'pvt' then 'Private Service' when 'c360' then 'Care 360' end;
$$;

-- The typed ticket within the chosen project (the user, 9 Dec: project first; "if only number also in ap only it will
-- check"). A bare number takes the project's own prefix: Private Service MPT, Care 360 PMPT.
create or replace function public.cel_ticket(p_ticket text, p_project text) returns jsonb
language sql stable security definer set search_path = public as $$
  with k as (
    select cel_ticket_key(p_ticket) as typed,
           case when btrim(coalesce(p_ticket, '')) !~ '^[0-9]+$' then array[cel_ticket_key(p_ticket)]
                when p_project = 'Private Service' then array['MPT' || cel_ticket_key(p_ticket)]
                when p_project = 'Care 360' then array['PMPT' || cel_ticket_key(p_ticket)]
                else array[cel_ticket_key(p_ticket)] end as keys
  )
  select case when cel_me() is null or (select typed from k) = '' then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('state', t.state, 'project', cel_project_of(t.state), 'ticket', t.ticket,
             'barcode', t.barcode, 'hospital', t.hospital, 'district', t.district, 'equipment', t.equipment,
             'make', t.make, 'model', t.model, 'logged_on', t.logged_on, 'status', t.status, 'closed', t.closed,
             'closed_on', t.closed_on) order by t.logged_on desc nulls last)
    from cel_ticket_index t, k where t.key = any (k.keys) and cel_project_of(t.state) = p_project), '[]'::jsonb) end;
$$;

-- A tracker upload's tickets (sent in parts; the first part with p_first clears that contract's old ones).
create or replace function public.cel_ticket_put(p_state text, p_rows jsonb, p_first boolean) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (coalesce(auth.role(), '') = 'service_role' or in_scope(p_state)) then raise exception 'Not your contract.'; end if;
  if jsonb_array_length(coalesce(p_rows, '[]')) > 5000 then raise exception 'At most 5000 tickets at a time.'; end if;
  if p_first then delete from cel_ticket_index where state = p_state; end if;
  insert into cel_ticket_index (state, key, ticket, barcode, hospital, district, equipment, make, model, logged_on, status, closed, closed_on)
  select p_state, cel_ticket_key(x.t), x.t, nullif(x.b, ''), nullif(x.h, ''), nullif(x.d, ''), nullif(x.e, ''),
         nullif(x.m, ''), nullif(x.o, ''), x.l, nullif(x.s, ''), coalesce(x.c, false), x.r
  from jsonb_to_recordset(p_rows) as x(t text, b text, h text, d text, e text, m text, o text, l date, s text, c boolean, r date)
  where cel_ticket_key(x.t) <> ''
  on conflict (state, key) do update set ticket = excluded.ticket, barcode = excluded.barcode, hospital = excluded.hospital,
    district = excluded.district, equipment = excluded.equipment, make = excluded.make, model = excluded.model,
    logged_on = excluded.logged_on, status = excluded.status, closed = excluded.closed, closed_on = excluded.closed_on;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.cel_ticket(text, text), public.cel_ticket_put(text, jsonb, boolean) from public, anon;
grant execute on function public.cel_ticket(text, text), public.cel_ticket_put(text, jsonb, boolean) to authenticated, service_role;

-- What happened to the ticket elsewhere (the user, 9 Dec: "show closed in field also ie if closed in live or uploaded.
-- and need revive lab ticket, status, then pi no and status"). AP's field status comes live when a complaint is opened
-- and is kept on the complaint (cel_field_seen); every other project's from its tracker upload.
alter table cel_entries add column if not exists field_status text;
alter table cel_entries add column if not exists field_closed boolean;
alter table cel_entries add column if not exists field_closed_on date;
alter table cel_entries add column if not exists field_at timestamptz;

create or replace function public.cel_field_seen(p_id bigint, p_status text, p_closed boolean, p_closed_on date) returns void
language sql security definer set search_path = public as $$
  update cel_entries set field_status = nullif(btrim(p_status), ''), field_closed = p_closed, field_closed_on = p_closed_on, field_at = now()
  where id = p_id and cel_sees(employee_id);
$$;

-- A PI (Purchase indent) and its ticket, from the Purchase app's records: Kerala "Ticket#", AP / Rajasthan "Ticket No",
-- UP current calls keyed by MPTID. The PI number is the record's own key.
create or replace function public.cel_pi_index() returns table (project text, key text, pi_no text, status text, seen timestamptz)
language sql stable security definer set search_path = public as $$
  select case p.source_name when 'Kerala' then 'Kerala' when 'AP' then 'Andhra Pradesh' when 'Rajasthan' then 'Rajasthan' when 'UP' then 'Uttar Pradesh' end,
         cel_ticket_key(coalesce(p.data_json->>'Ticket#', p.data_json->>'Ticket No',
                                 case when p.record_key ~ ':MPTID=' then split_part(p.record_key, '=', 2) end)),
         coalesce(nullif(btrim(p.data_json->>'PR Id'), ''),
                  btrim(regexp_replace(split_part(p.record_key, '=', 2), '\s*\(.*$', ''))),
         p.status, p.last_seen_at
  from cyrix.pi_records p
  where coalesce(p.data_json->>'Ticket#', p.data_json->>'Ticket No', case when p.record_key ~ ':MPTID=' then 'x' end) is not null;
$$;

create or replace function public.cel_list(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  -- Who may be seen is worked out once (everybody below me in the line), not per complaint.
  with recursive who as (
    select current_employee_id() as me, cel_open() as ok, (cel_all() or cel_test()) as every
  ),
  down as (
    select e.id from employees e, who where e.reporting_manager_id = who.me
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

revoke all on function public.cel_field_seen(bigint, text, boolean, date), public.cel_pi_index() from public, anon;
grant execute on function public.cel_field_seen(bigint, text, boolean, date) to authenticated, service_role;
grant execute on function public.cel_pi_index() to service_role;

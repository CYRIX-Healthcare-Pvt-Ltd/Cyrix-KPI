-- 0348 KPI automation, steps 1 and 2 (the user, 15 Dec): the data the KL field engineers' automatic KPIs are worked out
-- from. Nothing reads it into a KPI yet; that is step 3.
--
--   ka_cyr_map   CYR ID (KL Mobilise "Assigned") -> employee. Seeded once from Book1 (the user, 15 Dec: SW Admin uploads
--                no Excel; the project team does); after that SW Admin, the
--                person's reporting manager or a BEMMP project head with Kerala in scope may add or change a line.
--   ka_tm        KL TM tickets: CYR ID, PI (Indent), logged and resolved days, barcode. Sent by the BEMMP upload of
--                TM-KL (the same daily upload), the last 13 months, replaced whole each time.
--   ka_pm        KL PM report rows: Schedule Id, CYR ID, barcode, Upload Date (column O, which decides the month).
--                Uploaded in BEMMP by the KL project team (whoever uploads TM-KL), daily like TM; a Schedule Id seen again is updated, never doubled.

create table if not exists ka_cyr_map (
  cyr text primary key check (cyr ~ '^CYR[0-9]+$'),
  employee_id uuid not null references employees(id) on delete cascade,
  updated_by uuid references employees(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists ka_cyr_map_emp on ka_cyr_map (employee_id);
alter table ka_cyr_map enable row level security;  -- through the functions only

create table if not exists ka_cyr_log (
  id bigint generated always as identity primary key,
  cyr text not null,
  old_employee uuid,
  new_employee uuid,
  by_id uuid,
  at timestamptz not null default now()
);
alter table ka_cyr_log enable row level security;

create table if not exists ka_tm (
  state text not null,
  ticket text not null,
  barcode text,
  cyr text,
  pi boolean,
  logged_on date,
  resolved_on date,
  primary key (state, ticket)
);
create index if not exists ka_tm_cyr on ka_tm (state, cyr, logged_on);
create index if not exists ka_tm_barcode on ka_tm (state, barcode, logged_on);
alter table ka_tm enable row level security;

create table if not exists ka_pm (
  state text not null default 'kl',
  schedule_id text not null,
  cyr text,
  barcode text,
  status text,
  uploaded_on date,
  primary key (state, schedule_id)
);
create index if not exists ka_pm_cyr on ka_pm (state, cyr, uploaded_on);
alter table ka_pm enable row level security;

create table if not exists ka_uploads (
  id bigint generated always as identity primary key,
  state text not null,
  kind text not null check (kind in ('tm', 'pm', 'map')),
  rows int not null default 0,
  by_id uuid references employees(id) on delete set null,
  at timestamptz not null default now()
);
alter table ka_uploads enable row level security;

/** Who may change a CYR ID line for this person: SW Admin, their reporting manager, or a KL project head. */
create or replace function public.ka_can_map(p_employee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(is_sw_admin(), false)
      or exists (select 1 from employees e where e.id = p_employee and e.reporting_manager_id = current_employee_id())
      or exists (select 1 from profile p where p.id = auth.uid() and p.role::text = 'project_head' and in_scope('kl'))
$$;

/** The mapping, for SW Admin: every line with the person and who changed it last. */
create or replace function public.ka_cyr_list() returns table (cyr text, employee_id uuid, ecode text, name text,
  function_name text, by_name text, by_ecode text, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(is_sw_admin(), false) then raise exception 'Only SW Admin sees the whole list'; end if;
  return query
    select m.cyr, m.employee_id, e.ecode, e.full_name, e.function_name, b.full_name, b.ecode, m.updated_at
      from ka_cyr_map m join employees e on e.id = m.employee_id left join employees b on b.id = m.updated_by
     order by nullif(regexp_replace(m.cyr, '\D', '', 'g'), '')::int;
end $$;

/** One line: CYR ID to an E-code; an empty E-code removes the line. */
create or replace function public.ka_cyr_set(p_cyr text, p_ecode text) returns void
language plpgsql security definer set search_path = public as $$
declare c text := upper(btrim(p_cyr)); emp uuid; old uuid;
begin
  if c !~ '^CYR[0-9]+$' then raise exception 'A CYR ID looks like CYR123'; end if;
  select employee_id into old from ka_cyr_map where cyr = c;
  if coalesce(btrim(p_ecode), '') = '' then
    if old is null then return; end if;
    if not ka_can_map(old) then raise exception 'You cannot change this CYR ID'; end if;
    delete from ka_cyr_map where cyr = c;
  else
    select id into emp from employees where upper(ecode) = upper(btrim(p_ecode));
    if emp is null then raise exception 'No employee with E-code %', upper(btrim(p_ecode)); end if;
    if not ka_can_map(emp) or (old is not null and old <> emp and not ka_can_map(old)) then
      raise exception 'You cannot change this CYR ID';
    end if;
    insert into ka_cyr_map (cyr, employee_id, updated_by, updated_at) values (c, emp, current_employee_id(), now())
      on conflict (cyr) do update set employee_id = excluded.employee_id, updated_by = excluded.updated_by, updated_at = now();
  end if;
  if old is distinct from emp then
    insert into ka_cyr_log (cyr, old_employee, new_employee, by_id) values (c, old, emp, current_employee_id());
  end if;
end $$;

/**
 * Book1 by SW Admin: [{c: 'CYR11', e: 'E625'}, ...]. Lines whose E-code is not an employee come back, not saved;
 * a CYR ID already mapped to somebody else is changed and logged.
 */
create or replace function public.ka_cyr_upload(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := current_employee_id(); saved int := 0; missing jsonb;
begin
  if not (coalesce(auth.role(), '') = 'service_role' or exists (select 1 from profile p where p.id = auth.uid() and p.role::text = 'project_head' and in_scope('kl'))) then
    raise exception 'Only the KL project head uploads the CYR ID list'; end if;
  if jsonb_array_length(coalesce(p_rows, '[]')) > 5000 then raise exception 'At most 5000 lines at a time'; end if;
  create temp table _in on commit drop as
    select distinct on (upper(btrim(x.c))) upper(btrim(x.c)) cyr, upper(btrim(x.e)) ecode, e.id emp
      from jsonb_to_recordset(p_rows) as x(c text, e text)
      left join employees e on upper(e.ecode) = upper(btrim(x.e))
     where upper(btrim(x.c)) ~ '^CYR[0-9]+$' and coalesce(btrim(x.e), '') <> '';
  select coalesce(jsonb_agg(jsonb_build_object('cyr', cyr, 'ecode', ecode) order by cyr), '[]') into missing from _in where emp is null;
  insert into ka_cyr_log (cyr, old_employee, new_employee, by_id)
    select i.cyr, m.employee_id, i.emp, me from _in i left join ka_cyr_map m on m.cyr = i.cyr
     where i.emp is not null and m.employee_id is distinct from i.emp;
  insert into ka_cyr_map (cyr, employee_id, updated_by, updated_at)
    select cyr, emp, me, now() from _in where emp is not null
  on conflict (cyr) do update set employee_id = excluded.employee_id, updated_by = excluded.updated_by, updated_at = now()
    where ka_cyr_map.employee_id <> excluded.employee_id;
  get diagnostics saved = row_count;
  insert into ka_uploads (state, kind, rows, by_id) values ('kl', 'map', (select count(*) from _in where emp is not null), me);
  return jsonb_build_object('saved', saved, 'missing', missing);
end $$;

/**
 * The BEMMP upload of TM-KL, in parts of 5000: [{t, b, c, p, l, r}] = ticket, barcode, CYR ID, PI (true/false/null),
 * logged day, resolved day. The first part clears the state's tickets, so each upload replaces the last.
 */
create or replace function public.ka_tm_put(p_state text, p_rows jsonb, p_first boolean) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (coalesce(auth.role(), '') = 'service_role' or in_scope(p_state)) then raise exception 'Not your contract.'; end if;
  if p_state <> 'kl' then return 0; end if;
  if jsonb_array_length(coalesce(p_rows, '[]')) > 5000 then raise exception 'At most 5000 tickets at a time.'; end if;
  if p_first then
    delete from ka_tm where state = p_state;
    insert into ka_uploads (state, kind, rows, by_id) values (p_state, 'tm', 0, current_employee_id());
  end if;
  insert into ka_tm (state, ticket, barcode, cyr, pi, logged_on, resolved_on)
  select p_state, btrim(x.t), nullif(btrim(x.b), ''), nullif(upper(btrim(x.c)), ''), x.p, x.l, x.r
    from jsonb_to_recordset(p_rows) as x(t text, b text, c text, p boolean, l date, r date)
   where coalesce(btrim(x.t), '') <> ''
  on conflict (state, ticket) do update set barcode = excluded.barcode, cyr = excluded.cyr, pi = excluded.pi,
    logged_on = excluded.logged_on, resolved_on = excluded.resolved_on;
  get diagnostics n = row_count;
  update ka_uploads set rows = rows + n where id = (select max(id) from ka_uploads where state = p_state and kind = 'tm');
  return n;
end $$;

/** KL PM.xlsx, uploaded in BEMMP by the KL project team (as TM-KL), in parts of 5000: [{s, c, b, st, u}] = Schedule Id, CYR ID, barcode, status, Upload Date. */
create or replace function public.ka_pm_put(p_rows jsonb, p_first boolean) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (coalesce(auth.role(), '') = 'service_role' or in_scope('kl')) then raise exception 'Not your contract.'; end if;
  if jsonb_array_length(coalesce(p_rows, '[]')) > 5000 then raise exception 'At most 5000 rows at a time.'; end if;
  if p_first then insert into ka_uploads (state, kind, rows, by_id) values ('kl', 'pm', 0, current_employee_id()); end if;
  insert into ka_pm (state, schedule_id, cyr, barcode, status, uploaded_on)
  select 'kl', btrim(x.s), nullif(upper(btrim(x.c)), ''), nullif(btrim(x.b), ''), nullif(btrim(x.st), ''), x.u
    from jsonb_to_recordset(p_rows) as x(s text, c text, b text, st text, u date)
   where coalesce(btrim(x.s), '') <> ''
  on conflict (state, schedule_id) do update set cyr = excluded.cyr, barcode = excluded.barcode, status = excluded.status,
    uploaded_on = excluded.uploaded_on;
  get diagnostics n = row_count;
  update ka_uploads set rows = rows + n where id = (select max(id) from ka_uploads where state = 'kl' and kind = 'pm');
  return n;
end $$;

/** What SW Admin sees above the uploads: rows held, last upload and by whom, and CYR IDs not yet mapped. */
create or replace function public.ka_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare since date := (date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '1 month')::date;
begin
  if not (coalesce(is_sw_admin(), false) or in_scope('kl')) then raise exception 'Not your contract.'; end if;
  return jsonb_build_object(
    'map', (select count(*) from ka_cyr_map),
    'tm', (select count(*) from ka_tm where state = 'kl'),
    'pm', (select count(*) from ka_pm where state = 'kl'),
    'last', (select coalesce(jsonb_object_agg(kind, jsonb_build_object('at', at, 'rows', rows, 'by', by_name)), '{}') from (
       select distinct on (u.kind) u.kind, u.at, u.rows, coalesce(e.full_name || ' (' || e.ecode || ')', 'BEMMP upload') by_name
         from ka_uploads u left join employees e on e.id = u.by_id where u.state = 'kl' order by u.kind, u.at desc) l),
    'unmapped', (select coalesce(jsonb_agg(jsonb_build_object('cyr', cyr, 'n', n) order by n desc), '[]') from (
       select t.cyr, count(*) n from (select cyr from ka_tm where state = 'kl' and logged_on >= since
                                       union all select cyr from ka_pm where state = 'kl' and uploaded_on >= since) t
        where t.cyr is not null and not exists (select 1 from ka_cyr_map m where m.cyr = t.cyr) group by t.cyr) u)
  );
end $$;

revoke all on function public.ka_can_map(uuid), public.ka_cyr_list(), public.ka_cyr_set(text, text), public.ka_cyr_upload(jsonb),
  public.ka_tm_put(text, jsonb, boolean), public.ka_pm_put(jsonb, boolean), public.ka_status() from public, anon;
grant execute on function public.ka_can_map(uuid), public.ka_cyr_list(), public.ka_cyr_set(text, text), public.ka_cyr_upload(jsonb),
  public.ka_tm_put(text, jsonb, boolean), public.ka_pm_put(jsonb, boolean), public.ka_status() to authenticated;

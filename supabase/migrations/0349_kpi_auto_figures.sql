-- 0349 KPI automation, steps 3-5 (the user, 15 Dec): KL engineers' automatic KPI figures from ka_tm / ka_pm (0348).
--
--   kpi_assignment_items.auto_source   'ftfr' | 'pi' | 'repeat' | 'productivity' | null (typed). Set by SW Admin, the
--                                      reporting manager or a KL project head (ka_can_map).
--   ka_test_borrow                     a test login shows a real engineer's figures, view only (E8888 -> CYR192).
--   ka_figures(employee, month)        the four figures for a month.
--   trg_zz_ka_auto                     an automatic KPI's achieved is the figure, whatever is typed; test logins only.
--
-- Rules (agreed 15 Dec):
--   FTFR          logged in the month, resolved the same or next day (a Sunday next day gives one more day) ÷ logged.
--   PI            logged in the month with Indent = No ÷ logged (%).
--   Repeat        tickets logged in the month whose barcode had a ticket in the 30 days before; charged to whoever
--                 had that earlier ticket.
--   Productivity  TM tickets resolved in the month + PM rows with Upload Date in the month.

alter table kpi_assignment_items add column if not exists auto_source text
  check (auto_source in ('ftfr', 'pi', 'repeat', 'productivity'));

create table if not exists ka_test_borrow (
  employee_id uuid primary key references employees(id) on delete cascade,
  cyr text not null
);
alter table ka_test_borrow enable row level security;
insert into ka_test_borrow (employee_id, cyr) select id, 'CYR192' from employees where ecode = 'E8888'
  on conflict (employee_id) do update set cyr = excluded.cyr;

/** Automatic figures are for test logins only for now (the user, 15 Dec). */
create or replace function public.ka_on_for(p_employee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees where id = p_employee and upper(ecode) in ('E6666', 'E7777', 'E8888', 'E9999'))
$$;

create or replace function public.ka_cyrs(p_employee uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct cyr), '{}') from (
    select cyr from ka_cyr_map where employee_id = p_employee
    union all select cyr from ka_test_borrow where employee_id = p_employee) x
$$;

/** The four figures for one person and month; null where there is nothing to count. */
create or replace function public.ka_figures(p_employee uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c text[] := ka_cyrs(p_employee);
  m0 date := date_trunc('month', p_month)::date;
  m1 date := (date_trunc('month', p_month) + interval '1 month')::date;
  logged int; ftfr int; nopi int; rep int; tm_res int; pm int;
begin
  if cardinality(c) = 0 then return jsonb_build_object('cyrs', c); end if;
  select count(*),
         count(*) filter (where resolved_on is not null and (resolved_on - logged_on <= 1
           or (resolved_on - logged_on = 2 and extract(dow from logged_on + 1) = 0))),
         count(*) filter (where pi = false)
    into logged, ftfr, nopi
    from ka_tm where state = 'kl' and cyr = any (c) and logged_on >= m0 and logged_on < m1;
  select count(*) into tm_res from ka_tm where state = 'kl' and cyr = any (c) and resolved_on >= m0 and resolved_on < m1;
  select count(*) into pm from ka_pm where state = 'kl' and cyr = any (c) and uploaded_on >= m0 and uploaded_on < m1;
  select count(*) into rep from ka_tm t2
   cross join lateral (select t1.cyr from ka_tm t1
     where t1.state = 'kl' and t1.barcode = t2.barcode and t1.ticket <> t2.ticket
       and t1.logged_on >= t2.logged_on - 30 and (t1.logged_on < t2.logged_on or (t1.logged_on = t2.logged_on and t1.ticket < t2.ticket))
     order by t1.logged_on desc, t1.ticket desc limit 1) prev
   where t2.state = 'kl' and t2.barcode is not null and t2.logged_on >= m0 and t2.logged_on < m1 and prev.cyr = any (c);
  return jsonb_build_object('cyrs', c, 'logged', logged, 'ftfr_n', ftfr, 'nopi_n', nopi, 'tm_resolved', tm_res, 'pm', pm,
    'ftfr', case when logged > 0 then round(100.0 * ftfr / logged, 1) end,
    'pi', case when logged > 0 then round(100.0 * nopi / logged, 1) end,
    'repeat', rep,
    'productivity', case when tm_res + pm > 0 or logged > 0 then tm_res + pm end);
end $$;

create or replace function public.ka_item_value(p_item uuid, p_submission uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select (ka_figures(s.employee_id, s.period_month) ->> ai.auto_source)::numeric
    from kpi_submissions s, kpi_assignment_items ai
   where s.id = p_submission and ai.id = p_item and ai.auto_source is not null and ka_on_for(s.employee_id)
$$;

create or replace function public.ka_auto_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare v numeric; src text;
begin
  select auto_source into src from kpi_assignment_items where id = new.assignment_item_id;
  if src is null then return new; end if;
  if not exists (select 1 from kpi_submissions s where s.id = new.submission_id and ka_on_for(s.employee_id)) then return new; end if;
  v := ka_item_value(new.assignment_item_id, new.submission_id);
  new.self_achieved := v;
  if new.manager_achieved is not null then new.manager_achieved := v; end if;
  return new;
end $$;
drop trigger if exists trg_zz_ka_auto on kpi_submission_items;
create trigger trg_zz_ka_auto before insert or update on kpi_submission_items
  for each row execute function ka_auto_item();

/** For the month screens: which items are automatic, their figure and how it was reached; fills them in. */
create or replace function public.ka_fill(p_submission uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s record; f jsonb;
begin
  select * into s from kpi_submissions where id = p_submission;
  if s.id is null or not ka_on_for(s.employee_id) then return '{}'; end if;
  if not (s.employee_id = current_employee_id() or s.manager_id = current_employee_id() or coalesce(is_sw_admin(), false)
          or coalesce(is_hr(), false)) then return '{}'; end if;
  f := ka_figures(s.employee_id, s.period_month);
  begin
    update kpi_submission_items i set self_achieved = i.self_achieved
      from kpi_assignment_items ai
     where i.submission_id = p_submission and ai.id = i.assignment_item_id and ai.auto_source is not null
       and i.self_achieved is distinct from (f ->> ai.auto_source)::numeric;
  exception when others then null;  -- a closed month keeps what it has
  end;
  return jsonb_build_object('figures', f, 'items', coalesce((select jsonb_object_agg(i.id, ai.auto_source)
    from kpi_submission_items i join kpi_assignment_items ai on ai.id = i.assignment_item_id
   where i.submission_id = p_submission and ai.auto_source is not null), '{}'));
end $$;

/** Step 4/5: the people the caller may set up — SW Admin everybody with a CYR ID or KL; a manager their reportees. */
create or replace function public.ka_people() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'ecode', e.ecode, 'name', e.full_name,
      'cyrs', (select coalesce(jsonb_agg(m.cyr order by m.cyr), '[]') from ka_cyr_map m where m.employee_id = e.id),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('id', ai.id, 'kra', ai.kra, 'auto', ai.auto_source) order by ai.sort_order), '[]')
                  from kpi_assignments a join kpi_assignment_items ai on ai.assignment_id = a.id
                 where a.employee_id = e.id and a.status = 'active' and ai.section = 'job_role'))
      order by e.full_name)
    from employees e
   where e.is_active is not false
     and ((coalesce(is_sw_admin(), false) and (e.function_name = 'KLBEMP' or exists (select 1 from ka_cyr_map m where m.employee_id = e.id)
                                                or ka_on_for(e.id)))
          or e.reporting_manager_id = current_employee_id()
          or (exists (select 1 from profile p where p.id = auth.uid() and p.role::text = 'project_head' and in_scope('kl'))
              and e.function_name = 'KLBEMP'))), '[]');
end $$;

create or replace function public.ka_set_auto(p_item uuid, p_source text) returns void
language plpgsql security definer set search_path = public as $$
declare emp uuid;
begin
  select a.employee_id into emp from kpi_assignment_items ai join kpi_assignments a on a.id = ai.assignment_id where ai.id = p_item;
  if emp is null then raise exception 'KPI not found'; end if;
  if not ka_can_map(emp) then raise exception 'You cannot change this KPI'; end if;
  update kpi_assignment_items set auto_source = nullif(p_source, '') where id = p_item;
end $$;

-- Ajith George's KPI on E8888 (applied 15 Dec): link the four.
update kpi_assignment_items ai set auto_source = case ai.kra when 'FTFR' then 'ftfr' when 'Productivity & Service Efficiency' then 'productivity'
    when 'First-Time Resolution' then 'pi' when 'Service Quality & Reliability' then 'repeat' end
  from kpi_assignments a join employees e on e.id = a.employee_id
 where ai.assignment_id = a.id and e.ecode = 'E8888' and a.status = 'active' and ai.section = 'job_role';

revoke all on function public.ka_on_for(uuid), public.ka_cyrs(uuid), public.ka_figures(uuid, date), public.ka_item_value(uuid, uuid),
  public.ka_fill(uuid), public.ka_people(), public.ka_set_auto(uuid, text) from public, anon;
grant execute on function public.ka_fill(uuid), public.ka_people(), public.ka_set_auto(uuid, text) to authenticated;

-- 0352 KPI automation, the full flow (the user, 16 Dec; screens for test logins only):
--   kpi_template_items.auto_source   a manager sets Auto on the team template: everybody on it, and every new joiner who
--                                    starts from it, gets it. Kept across template saves, matched by KRA.
--   trg_ka_template_auto             an assignment row from a template takes the template's Auto for its KRA.
--   ka_my_templates, ka_set_template_auto, ka_people (+ template), ka_set_auto (template wins), ka_fill (+ upload times).

alter table kpi_template_items add column if not exists auto_source text
  check (auto_source in ('ftfr', 'pi', 'repeat', 'productivity'));

create or replace function public.save_team_template(p_name text, p_fy text, p_rows jsonb, p_template_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me      uuid := current_employee_id();
  clean   text := btrim(coalesce(p_name, ''));
  tpl     uuid := p_template_id;
  n       int;
  kept    jsonb := '{}';  -- 0352: Auto per KRA, kept across saves (the editor does not send it)
begin
  if me is null then
    raise exception 'Only a signed-in employee can save a template';
  end if;
  if clean = '' then
    raise exception 'Give the template a name';
  end if;
  if length(clean) > 60 then
    raise exception 'That name is too long — 60 characters at most';
  end if;

  select count(*) into n from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb));
  if n = 0 then
    raise exception 'A template needs at least one row';
  end if;

  if exists (
    select 1 from kpi_templates t
    where t.owner_id = me
      and t.financial_year = p_fy
      and lower(btrim(t.name)) = lower(clean)
      -- A removed template is archived, not deleted, and must not keep
      -- its name out of use (0134).
      and t.status = 'active'
      and (tpl is null or t.id <> tpl)
  ) then
    raise exception 'You already have a template called "%" this year', clean;
  end if;

  if tpl is null then
    insert into kpi_templates (
      name, owner_id, created_by, financial_year, status, version, job_role_id
    ) values (clean, me, me, p_fy, 'active', 1, null)
    returning id into tpl;
  else
    update kpi_templates
    set name = clean, updated_at = now()
    where id = tpl and owner_id = me;
    if not found then
      raise exception 'That template is not yours to change';
    end if;
    select coalesce(jsonb_object_agg(lower(btrim(kra)), auto_source), '{}') into kept
      from kpi_template_items where template_id = tpl and auto_source is not null;
    delete from kpi_template_items where template_id = tpl;
  end if;

  insert into kpi_template_items (
    template_id, section, kra, kpi_description, weightage,
    target_value, target_unit, scoring_rule, rule_params, alternates, sort_order, auto_source
  )
  select
    tpl,
    'job_role',
    btrim(r ->> 'kra'),
    nullif(btrim(coalesce(r ->> 'kpi_description', '')), ''),
    coalesce((r ->> 'weightage')::numeric, 0),
    nullif(r ->> 'target_value', '')::numeric,
    nullif(btrim(coalesce(r ->> 'target_unit', '')), ''),
    coalesce(nullif(r ->> 'scoring_rule', ''), 'higher_capped'),
    coalesce(r -> 'rule_params', '{}'::jsonb),
    -- Anything but an array is treated as none rather than refused: the
    -- check constraint would take the whole save down over a field the
    -- person filling in the form never sees.
    case when jsonb_typeof(r -> 'alternates') = 'array'
         then r -> 'alternates' else '[]'::jsonb end,
    row_number() over (),
    coalesce(nullif(r ->> 'auto_source', ''), kept ->> lower(btrim(r ->> 'kra')))
  from jsonb_array_elements(p_rows) r
  where btrim(coalesce(r ->> 'kra', '')) <> '';

  return tpl;
end $function$;


/** An assignment row from a template takes the template's Auto for the same KRA. */
create or replace function public.ka_template_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if new.section <> 'job_role' then return new; end if;
  select ti.auto_source into v
    from kpi_assignments a join kpi_template_items ti on ti.template_id = a.source_template_id
   where a.id = new.assignment_id and ti.section = 'job_role' and ti.auto_source is not null
     and lower(btrim(ti.kra)) = lower(btrim(new.kra))
   limit 1;
  if v is not null then new.auto_source := v; end if;
  return new;
end $$;
drop trigger if exists trg_ka_template_auto on kpi_assignment_items;
create trigger trg_ka_template_auto before insert or update on kpi_assignment_items
  for each row execute function ka_template_auto();

/** The caller's own team templates, with their job-role KPIs and how many people are on each. */
create or replace function public.ka_my_templates() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name,
      'people', (select count(*) from kpi_assignments a where a.source_template_id = t.id and a.status = 'active'),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('id', ti.id, 'kra', ti.kra, 'auto', ti.auto_source) order by ti.sort_order), '[]')
                  from kpi_template_items ti where ti.template_id = t.id and ti.section = 'job_role'))
    order by t.name), '[]')
  from kpi_templates t
  where t.owner_id = current_employee_id() and t.status = 'active'
$$;

/** Auto on a template KPI, and on everybody on that template now. Returns how many people's KPIs changed. */
create or replace function public.ka_set_template_auto(p_item uuid, p_source text) returns int
language plpgsql security definer set search_path = public as $$
declare t uuid; k text; n int; src text := nullif(p_source, '');
begin
  select ti.template_id, lower(btrim(ti.kra)) into t, k
    from kpi_template_items ti join kpi_templates tp on tp.id = ti.template_id
   where ti.id = p_item and ti.section = 'job_role' and (tp.owner_id = current_employee_id() or coalesce(is_sw_admin(), false));
  if t is null then raise exception 'You cannot change this template'; end if;
  update kpi_template_items set auto_source = src where id = p_item;
  update kpi_assignment_items ai set auto_source = src
    from kpi_assignments a
   where a.id = ai.assignment_id and a.source_template_id = t and a.status = 'active'
     and ai.section = 'job_role' and lower(btrim(ai.kra)) = k;
  get diagnostics n = row_count;
  return n;
end $$;

/** One person's KPI: refused when the team template already sets it. */
create or replace function public.ka_set_auto(p_item uuid, p_source text) returns void
language plpgsql security definer set search_path = public as $$
declare emp uuid;
begin
  select a.employee_id into emp from kpi_assignment_items ai join kpi_assignments a on a.id = ai.assignment_id where ai.id = p_item;
  if emp is null then raise exception 'KPI not found'; end if;
  if not ka_can_map(emp) then raise exception 'You cannot change this KPI'; end if;
  if exists (select 1 from kpi_assignment_items ai join kpi_assignments a on a.id = ai.assignment_id
               join kpi_template_items ti on ti.template_id = a.source_template_id
              where ai.id = p_item and ti.section = 'job_role' and ti.auto_source is not null
                and lower(btrim(ti.kra)) = lower(btrim(ai.kra))) then
    raise exception 'Set on the team template. Change it there';
  end if;
  update kpi_assignment_items set auto_source = nullif(p_source, '') where id = p_item;
end $$;

/** The people the caller may set up, now with their template and which choice comes from it. */
create or replace function public.ka_people() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'ecode', e.ecode, 'name', e.full_name,
      'cyrs', (select coalesce(jsonb_agg(m.cyr order by m.cyr), '[]') from ka_cyr_map m where m.employee_id = e.id),
      'template', (select t.name from kpi_assignments a join kpi_templates t on t.id = a.source_template_id
                    where a.employee_id = e.id and a.status = 'active' limit 1),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('id', ai.id, 'kra', ai.kra, 'auto', ai.auto_source,
                  'tpl', exists (select 1 from kpi_template_items ti where ti.template_id = a.source_template_id
                                   and ti.section = 'job_role' and ti.auto_source is not null
                                   and lower(btrim(ti.kra)) = lower(btrim(ai.kra)))) order by ai.sort_order), '[]')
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

/** For the month screens: the automatic items, their figures, how they were reached, and when the files last came in. */
create or replace function public.ka_fill(p_submission uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s record; f jsonb;
begin
  select * into s from kpi_submissions where id = p_submission;
  if s.id is null or not ka_on_for(s.employee_id) then return '{}'; end if;
  if not (s.employee_id = current_employee_id() or s.manager_id = current_employee_id() or coalesce(is_sw_admin(), false)) then return '{}'; end if;
  f := ka_figures(s.employee_id, s.period_month)
       || jsonb_build_object('tm_at', (select max(at) from ka_uploads where state = 'kl' and kind = 'tm'),
                             'pm_at', (select max(at) from ka_uploads where state = 'kl' and kind = 'pm'));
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

revoke all on function public.ka_template_auto(), public.ka_my_templates(), public.ka_set_template_auto(uuid, text) from public, anon;
grant execute on function public.ka_my_templates(), public.ka_set_template_auto(uuid, text) to authenticated;

-- The test template: E9999's "Service Engineer" (only E8888 on it) holds Ajith George's KPIs, as E8888 now does, so a
-- template save never puts the old ones back.
delete from kpi_template_items where template_id = '0b149fde-a82f-4a19-ac58-de251d61d183' and section = 'job_role';
insert into kpi_template_items (template_id, section, kra, kpi_description, weightage, target_value, target_unit,
                                scoring_rule, rule_params, alternates, sort_order)
select '0b149fde-a82f-4a19-ac58-de251d61d183', ai.section, ai.kra, ai.kpi_description, ai.weightage, ai.target_value,
       ai.target_unit, ai.scoring_rule, ai.rule_params, coalesce(ai.alternates, '[]'), ai.sort_order
  from kpi_assignment_items ai join kpi_assignments a on a.id = ai.assignment_id join employees e on e.id = a.employee_id
 where e.ecode = 'E916' and a.status = 'active' and ai.section = 'job_role';

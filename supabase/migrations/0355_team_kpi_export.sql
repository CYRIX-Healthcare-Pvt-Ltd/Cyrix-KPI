-- =====================================================================
-- Cyrix KPI  ·  0355  ·  Download all reaches the whole line
--
-- The user, 18 Dec: "in sarath, will sarath gets full down reportees
-- kpi?" Team KPI templates → Download all read employees and KPIs with
-- the caller's own row rules, which show a manager only their direct
-- reports (Sarath K B saw 8 of the 191 below him). This hands back, for
-- everybody active at every level below the caller, only what the
-- download prints: job title, function and the year's KPI rows. No names.
-- p_direct (the user: "give option download direct reportees or full
-- team"): only the people who report straight to the caller.
-- =====================================================================

create or replace function public.team_kpi_export(p_fy text, p_direct boolean default false)
returns jsonb
language sql stable security definer set search_path = public as $$
  with recursive t(id) as (
    select id from employees where reporting_manager_id = current_employee_id()
    union
    select e.id from employees e join t on e.reporting_manager_id = t.id where not p_direct
  ),
  people as (select e.id, e.designation, e.function_name from t join employees e on e.id = t.id and e.is_active),
  asg as (select a.id, a.employee_id, a.core_values_weight from kpi_assignments a
          where a.financial_year = p_fy and a.employee_id in (select id from people))
  select jsonb_build_object(
    'people', coalesce((select jsonb_agg(to_jsonb(p)) from people p), '[]'::jsonb),
    'assignments', coalesce((select jsonb_agg(to_jsonb(a)) from asg a), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'assignment_id', i.assignment_id, 'section', i.section, 'kra', i.kra, 'kpi_description', i.kpi_description,
        'weightage', i.weightage, 'target_value', i.target_value, 'target_unit', i.target_unit,
        'scoring_rule', i.scoring_rule, 'sort_order', i.sort_order) order by i.assignment_id, i.sort_order)
      from kpi_assignment_items i where i.assignment_id in (select id from asg)), '[]'::jsonb))
  where current_employee_id() is not null
$$;

revoke all on function public.team_kpi_export(text, boolean) from public, anon;
grant execute on function public.team_kpi_export(text, boolean) to authenticated;

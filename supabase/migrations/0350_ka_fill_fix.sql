-- 0350: ka_fill called is_hr(), which does not exist, so it failed and nothing locked (16 Dec). HR reads the month as it stands.
create or replace function public.ka_fill(p_submission uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s record; f jsonb;
begin
  select * into s from kpi_submissions where id = p_submission;
  if s.id is null or not ka_on_for(s.employee_id) then return '{}'; end if;
  if not (s.employee_id = current_employee_id() or s.manager_id = current_employee_id() or coalesce(is_sw_admin(), false)) then return '{}'; end if;
  f := ka_figures(s.employee_id, s.period_month);
  begin
    update kpi_submission_items i set self_achieved = i.self_achieved
      from kpi_assignment_items ai
     where i.submission_id = p_submission and ai.id = i.assignment_item_id and ai.auto_source is not null
       and i.self_achieved is distinct from (f ->> ai.auto_source)::numeric;
  exception when others then null;
  end;
  return jsonb_build_object('figures', f, 'items', coalesce((select jsonb_object_agg(i.id, ai.auto_source)
    from kpi_submission_items i join kpi_assignment_items ai on ai.id = i.assignment_item_id
   where i.submission_id = p_submission and ai.auto_source is not null), '{}'));
end $$;

-- =====================================================================
-- KPI · 0325 · Send back after the last day: the same day only, once a month
--
-- The user, 7 Dec 2026: the manager lost Send back once the team member's last day
-- (the 5th) had passed. "build same day, ie if today send back only today we can
-- fill, only 1 send back allowed per month".
--
-- - return_submission no longer refuses after the member's last day: the month
--   reopens for the member until the end of today (India), through reopen_tm_until.
--   Before the last day nothing changes: the member has until that day as before.
-- - One send back a month (return_count); a second is refused with the date of the first.
-- =====================================================================

alter table public.kpi_submissions add column if not exists return_count integer not null default 0;

-- Send backs already made count, so a month sent back before today cannot go back again.
update public.kpi_submissions s set return_count = x.n
  from (select entity_id, count(*)::int n from audit_log
         where entity_type = 'kpi_submission' and action = 'returned' group by entity_id) x
 where x.entity_id = s.id and s.return_count <> x.n;

create or replace function public.return_submission(p_submission_id uuid, p_reason text)
returns kpi_submissions language plpgsql security definer set search_path to 'public' as $function$
declare
  s kpi_submissions%rowtype;
  first_at timestamptz;
  eod timestamptz := ((now() at time zone 'Asia/Kolkata')::date + 1)::timestamp at time zone 'Asia/Kolkata' - interval '1 second';
begin
  select * into s from kpi_submissions where id = p_submission_id;
  if not found then raise exception 'Submission not found'; end if;
  if not (manages_employee(s.employee_id) or is_hr_admin()) then
    raise exception 'Only the reporting manager or HR can return this';
  end if;
  if s.status not in ('submitted','scored') then
    raise exception 'Only a submitted month can be returned (current: %)', s.status;
  end if;

  -- One send back a month (0325).
  if s.return_count >= 1 then
    select min(created_at) into first_at from audit_log
     where entity_type = 'kpi_submission' and entity_id = s.id and action = 'returned';
    raise exception 'Already sent back once this month%. Only one send back is allowed.',
      coalesce(' (' || to_char(first_at at time zone 'Asia/Kolkata', 'FMDD Mon') || ')', '');
  end if;

  perform set_config('cyrix.system_write', 'on', true);
  update kpi_submissions
     set status = 'returned', returned_at = now(), return_reason = p_reason,
         return_count = return_count + 1,
         -- After the member's last day: open for them until the end of today only (0325).
         reopen_tm_until = case
           when now() >= kpi_sub_deadline(s.period_month, 'tm', s.reopen_tm_until, s.employee_id, s.manager_id)
           then eod else reopen_tm_until end
   where id = p_submission_id returning * into s;
  perform set_config('cyrix.system_write', 'off', true);

  perform log_audit('kpi_submission', p_submission_id, 'returned',
                    jsonb_build_object('reason', p_reason, 'until', s.reopen_tm_until));
  return s;
end $function$;

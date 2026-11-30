/*
  0315 — The 5-minute bell check, worked out for everybody at once (the user, 30 Nov: "what is bell? how can we
  optimise it?"). push_bell_due took 0.8 s a run, 288 runs a day: 803 people gone through one by one, each with its own
  Revive Lab team, My Task and My Task team queries, and every bell line rewritten into push_bell_state each run even
  when nothing had changed. Now each kind is one query for everybody, the state is compared in one join, and only a
  changed line is written. What is sent, and to whom, is the same (checked against the old function before applying).
  Last version: Cyrix Tasks mt_0021 (My Task lines), 0291 (KPI lines at once).
*/
create or replace function public.push_bell_due()
 returns table(employee_id uuid, kind text, n integer, detail text)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  ids uuid[];
begin
  -- My Task (mt_0016): an overdue task whose owner asked for their manager to be told, written once.
  perform task_mark_overdue();

  ids := array(select distinct e.id from push_subscriptions s join employees e on e.id = s.employee_id
               where e.is_active and e.auth_user_id is not null);

  drop table if exists _rw;
  create temp table _rw on commit drop as select * from revive_waiting_now();
  drop table if exists _nt;
  create temp table _nt on commit drop as select * from bell_notifications_all(ids);

  drop table if exists _bf;
  create temp table _bf on commit drop as
  -- KPI's own lines (0291).
  select x.employee_id as eid, x.kind as k, x.n as cnt, x.latest as lat, null::text as det
    from _nt x where x.employee_id = any (ids)
  union all
  -- Revive Lab: tickets waiting on the person, the three latest named.
  select w.employee_id, 'revive', count(distinct w.ticket_id)::int, max(w.at),
         (select string_agg(y.code || ' · ' || y.why, ', ' order by y.at desc)
            from (select z.code, z.why, z.at from _rw z where z.employee_id = w.employee_id order by z.at desc limit 3) y)
    from _rw w where w.employee_id = any (ids)
   group by w.employee_id
  union all
  -- Revive Lab: what the manager's team raised in 30 days, the latest named.
  select t.mgr, 'revive_team', count(*)::int, max(t.created_at),
         (select split_part(m2.full_name, ' ', 1) || ' raised ' || tt.code || coalesce(' · ' || nullif(tt.spare_name, ''), '')
            from revive_tickets tt join employees m2 on m2.id = tt.raised_by
           where m2.reporting_manager_id = t.mgr and tt.created_at > now() - interval '30 days'
           order by tt.created_at desc limit 1)
    from (select m.reporting_manager_id as mgr, t0.created_at
            from revive_tickets t0 join employees m on m.id = t0.raised_by
           where t0.created_at > now() - interval '30 days' and m.reporting_manager_id = any (ids)) t
   group by t.mgr
  union all
  -- My Task (0220): what the manager did on this person's tasks, not opened yet.
  select q.eid, 'tasks', count(distinct q.task_id)::int, max(q.at),
         (select split_part(coalesce(b.full_name, 'Your manager'), ' ', 1) || ' ' || case e2.kind
            when 'assigned' then 'assigned you' when 'reminder' then 'sent a reminder on' when 'sent_back' then 'sent back'
            when 'approved' then 'approved' when 'reopened' then 'reopened' when 'due' then 'changed the due date of'
            when 'criticality' then 'changed how critical' when 'comment' then 'commented on'
            when 'progress' then coalesce(e2.note, 'updated progress') || ' on' when 'done' then 'completed' else 'changed' end
          || ' · ' || t2.title
            from task_events e2 join task_items t2 on t2.id = e2.task_id left join employees b on b.id = e2.by_id
           where t2.employee_id = q.eid and e2.seen_at is null and (t2.assigned_by is null or ((t2.release_on + time '09:00') at time zone 'Asia/Kolkata') <= now()) and e2.by_id is distinct from q.eid and e2.kind in ('assigned', 'reminder', 'sent_back', 'approved', 'reopened', 'due', 'criticality', 'comment')
           order by e2.at desc limit 1)
    from (select t.employee_id as eid, e.task_id, e.at
            from task_events e join task_items t on t.id = e.task_id
           where t.employee_id = any (ids) and e.seen_at is null and (t.assigned_by is null or ((t.release_on + time '09:00') at time zone 'Asia/Kolkata') <= now()) and e.by_id is distinct from t.employee_id and e.kind in ('assigned', 'reminder', 'sent_back', 'approved', 'reopened', 'due', 'criticality', 'comment')) q
   group by q.eid
  union all
  -- …and, to the manager who assigned a task (or is told of the person's own), the person's progress on it.
  select q.eid, 'tasks_team', count(distinct q.task_id)::int, max(q.at),
         (select split_part(coalesce(b.full_name, 'Your manager'), ' ', 1) || ' ' || case e2.kind
            when 'assigned' then 'assigned you' when 'reminder' then 'sent a reminder on' when 'sent_back' then 'sent back'
            when 'approved' then 'approved' when 'reopened' then 'reopened' when 'due' then 'changed the due date of'
            when 'criticality' then 'changed how critical' when 'comment' then 'commented on'
            when 'progress' then coalesce(e2.note, 'updated progress') || ' on' when 'done' then 'completed' when 'created' then 'added' when 'overdue' then 'is overdue on' else 'changed' end
          || ' · ' || t2.title
            from task_events e2 join task_items t2 on t2.id = e2.task_id left join employees b on b.id = e2.by_id
           where e2.by_id = t2.employee_id and e2.seen_at is null and (
           (t2.assigned_by = q.eid and e2.kind in ('progress', 'done', 'comment'))
           or (t2.assigned_by is null and t2.notify_manager and e2.kind in ('created', 'done', 'overdue')
               and exists (select 1 from employees o where o.id = t2.employee_id and o.reporting_manager_id = q.eid)))
           order by e2.at desc limit 1)
    from (select case when t.assigned_by is not null then t.assigned_by else o.reporting_manager_id end as eid, e.task_id, e.at
            from task_events e join task_items t on t.id = e.task_id left join employees o on o.id = t.employee_id
           where e.by_id = t.employee_id and e.seen_at is null and (
                 (t.assigned_by is not null and e.kind in ('progress', 'done', 'comment'))
              or (t.assigned_by is null and t.notify_manager and e.kind in ('created', 'done', 'overdue')))) q
   where q.eid = any (ids)
   group by q.eid;

  -- What is new against what each person was last told.
  return query
    select f.eid, f.k, f.cnt, f.det
      from _bf f left join push_bell_state st on st.employee_id = f.eid and st.kind = f.k
     where st.employee_id is null or f.cnt > st.n or coalesce(f.lat, '-infinity') > coalesce(st.latest, '-infinity');

  -- Written only where it changed.
  insert into push_bell_state as b (employee_id, kind, n, latest)
  select f.eid, f.k, f.cnt, f.lat
    from _bf f left join push_bell_state st on st.employee_id = f.eid and st.kind = f.k
   where st.employee_id is null or st.n is distinct from f.cnt or st.latest is distinct from f.lat
  on conflict on constraint push_bell_state_pkey do update set n = excluded.n, latest = excluded.latest;

  delete from push_bell_state b
   where b.employee_id = any (ids)
     and not exists (select 1 from _bf f where f.eid = b.employee_id and f.k = b.kind);
end $function$;

revoke all on function public.push_bell_due() from public, anon, authenticated;
grant execute on function public.push_bell_due() to service_role;

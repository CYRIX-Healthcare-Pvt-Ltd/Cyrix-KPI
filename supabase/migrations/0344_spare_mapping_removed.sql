-- 0344 Spare Mapping removed (the user, 14 Dec 2026: "keep only in github, remove from our app, versal, supabse,
-- bcz there is no user using it"). Its code stays on GitHub (Cyrix-Spare-Mapping); its live data was on the old
-- Tokyo project, which is being deleted. Backed up first to D:\Cyrix Supabase backups\spare-mapping-2026-12-14.
--
-- Stays, because other modules use it:
--   cyrix_item_master: Workplace's spare search and add read it. Its Spare-admin write rules go, so it is read-only
--     now (only Spare ever edited it); signed-in people still read it.
--   app_settings (KPI's), touch_updated_at (generic), app_role and BEMMP's own profile table and its employee trigger.
-- Spare's people list (profiles) goes too (the user, 14 Dec: "yes, add it and deploy"): bemp-ticket reads the
-- employee list since its version 9 (deployed 14 Dec), and nothing else read profiles but Spare and SW Admin's
-- Spare tab. So do the two triggers that copied employees and roles into it, and is_admin(), which read it.

-- Ops stops checking Spare's site; its uptime history goes with it (ops_check, ops_pending cascade).
delete from public.ops_target where id = 'spare';

-- The module itself. Nobody had it (0 rows in employee_modules).
delete from public.app_modules where code = 'spare';

-- Ops activity without Spare's history line.
CREATE OR REPLACE FUNCTION public.ops_overview(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  since timestamptz;
  out   jsonb;
begin
  if not is_ops_admin() then
    raise exception 'Ops admins only.' using errcode = '42501';
  end if;
  since := (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') - make_interval(days => greatest(1, least(coalesce(p_days, 30), 180)) - 1);

  with activity as (
    select 'kpi'::text as module, created_at as at, actor_id as who, action from audit_log where created_at >= since
    union all select 'bemmp', changed_at, changed_by, 'note: ' || column_name from meeting_note_history where changed_at >= since
    union all select 'revive', at, actor_id, coalesce(action, kind, status) from revive_ticket_events where at >= since
    union all select 'revive', at, actor_id, 'component: ' || action from revive_component_log where at >= since
    union all select 'travel', at, actor_id, action from te_events where at >= since
    union all select 'tasks', at, by_id, kind from task_events where at >= since
  )
  select jsonb_build_object(
    'since', since,
    'accounts', (
      select jsonb_build_object(
        'total',      count(*),
        'signed_in_1d',  count(*) filter (where last_sign_in_at > now() - interval '1 day'),
        'signed_in_7d',  count(*) filter (where last_sign_in_at > now() - interval '7 days'),
        'signed_in_30d', count(*) filter (where last_sign_in_at > now() - interval '30 days'),
        'never',      count(*) filter (where last_sign_in_at is null))
      from auth.users),
    -- One row per person per day they verified a sign-in on a device (0149).
    'signins_by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', d, 'users', n) order by d)
      from (select (verified_at at time zone 'Asia/Kolkata')::date d, count(distinct user_id) n
            from device_sessions where verified_at >= since group by 1) s), '[]'::jsonb),
    'grants', coalesce((
      select jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name, 'active', a.is_active, 'users', (
               select count(*) from employee_modules m where m.module_code = a.code)) order by a.sort_order)
      from app_modules a), '[]'::jsonb),
    'activity_by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', d, 'module', module, 'events', n) order by d, module)
      from (select (at at time zone 'Asia/Kolkata')::date d, module, count(*) n from activity group by 1, 2) s), '[]'::jsonb),
    'active_by_module', coalesce((
      select jsonb_agg(jsonb_build_object('module', module, 'users', u, 'events', n) order by n desc)
      from (select module, count(distinct who) u, count(*) n from activity group by 1) s), '[]'::jsonb),
    'top_actions', coalesce((
      select jsonb_agg(jsonb_build_object('module', module, 'action', action, 'events', n) order by n desc)
      from (select module, action, count(*) n from activity
            where at >= now() - interval '7 days' and action is not null
            group by 1, 2 order by 3 desc limit 20) s), '[]'::jsonb)
  ) into out
  from (select 1) one;

  return out;
end $function$;

drop view public.bluestar_item_tagging;

drop trigger trg_employees_sync_spare_profile on public.employees;
drop trigger trg_user_roles_sync_spare_admin on public.user_roles;
drop policy cyrix_item_master_admin_insert on public.cyrix_item_master;
drop policy cyrix_item_master_admin_update on public.cyrix_item_master;
drop policy cyrix_item_master_admin_delete on public.cyrix_item_master;

-- Functions built on Spare's row types go before their tables; the ones Spare's row rules and trigger call, after.
drop function public.apply_cyrix_mapping(uuid, text, uuid), public.set_cyrix_mapping(uuid, text),
  public.set_tag_cyrix_mapping(uuid, text), public.resolve_edit_request(uuid, boolean, text),
  public.bluestar_code_field_key(), public.bluestar_item_for_tag(uuid), public.bluestar_mapping_summary(uuid[]),
  public.bluestar_tag_counts(uuid[]), public.cyrix_mappings_for_name(text), public.delete_catalogue_rows(text, text, uuid[]);

drop table public.equipment_history, public.edit_requests, public.bluestar_item_mapping_history, public.user_facilities,
  public.equipment, public.facilities, public.field_definitions, public.catalogue_columns, public.bluestar_item_master,
  public.spare_settings, public.profiles;

drop function public.can_approve_mapping(), public.has_facility_access(uuid), public.is_pm_or_admin(),
  public.link_tags_to_inserted_items(), public.shares_facility_with(uuid), public.is_admin(),
  public.spare_sync_profile_from_employee(), public.spare_sync_admin_from_user_roles(), public.spare_identity_is_read_only();

drop type public.field_type, public.request_status, public.request_kind, public.user_role;

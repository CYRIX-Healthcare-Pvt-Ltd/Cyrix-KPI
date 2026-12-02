-- =====================================================================
-- Cyrix KPI  ·  0322  ·  Org chart shows the official email
--
-- The user, 2 Dec: "I hope it's okay to showcase the official email id
-- (****@cyrix.in)". org_people() is org_chart() (0321) plus work_email,
-- and only an @cyrix.in address is handed out, so a personal address typed
-- into the row by mistake never reaches the chart. Still no phone, grade or
-- date of joining.
--
-- A new function rather than a changed org_chart(): changing the return
-- type would need a drop, and a portal tab still open on the old build
-- keeps working against 0321 until it reloads. org_chart() can go later.
-- =====================================================================

create or replace function public.org_people()
returns table (id uuid, ecode text, full_name text, designation text, department text, function_name text,
               location text, manager_id uuid, has_photo boolean, work_email text)
language sql stable security definer set search_path = public as $$
  select e.id, e.ecode, e.full_name, e.designation, e.department, e.function_name::text, e.location,
         case when m.id is not null then e.reporting_manager_id end,
         e.avatar is not null,
         case when lower(e.work_email) like '%@cyrix.in' then lower(e.work_email) end
  from employees e
  left join employees m on m.id = e.reporting_manager_id
        and m.is_active and m.account_type = 'employee'
        and upper(m.ecode) not in ('E6666', 'E7777', 'E8888', 'E9999') and m.full_name not ilike '%- test%'
  where auth.uid() is not null
    and e.is_active and e.account_type = 'employee'
    and upper(e.ecode) not in ('E6666', 'E7777', 'E8888', 'E9999') and e.full_name not ilike '%- test%'
  order by e.full_name
$$;
revoke all on function public.org_people() from public, anon;
grant execute on function public.org_people() to authenticated;

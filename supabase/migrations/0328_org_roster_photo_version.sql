-- =====================================================================
-- Cyrix KPI  ·  0328  ·  Org chart notices a changed photo
--
-- The user, 8 Dec: "even if I update my PP on my account it doesn't reflect
-- on the chart". The chart keeps photos on the device so it opens fast, and
-- org_people() (0322) only said whether somebody HAS a photo, not which one,
-- so a kept photo was never replaced.
--
-- org_roster() is org_people() plus photo_at: avatar_updated_at as epoch
-- milliseconds, which set_my_avatar stamps on every upload. The page keeps
-- each photo with its photo_at and fetches it again when the two differ.
-- A new function rather than a changed return type, so tabs still open on
-- the previous build keep working against 0322.
-- =====================================================================

create or replace function public.org_roster()
returns table (id uuid, ecode text, full_name text, designation text, department text, function_name text,
               location text, manager_id uuid, has_photo boolean, work_email text, photo_at bigint)
language sql stable security definer set search_path = public as $$
  select e.id, e.ecode, e.full_name, e.designation, e.department, e.function_name::text, e.location,
         case when m.id is not null then e.reporting_manager_id end,
         e.avatar is not null,
         case when lower(e.work_email) like '%@cyrix.in' then lower(e.work_email) end,
         case when e.avatar is not null
              then (extract(epoch from coalesce(e.avatar_updated_at, e.updated_at)) * 1000)::bigint end
  from employees e
  left join employees m on m.id = e.reporting_manager_id
        and m.is_active and m.account_type = 'employee'
        and upper(m.ecode) not in ('E6666', 'E7777', 'E8888', 'E9999') and m.full_name not ilike '%- test%'
  where auth.uid() is not null
    and e.is_active and e.account_type = 'employee'
    and upper(e.ecode) not in ('E6666', 'E7777', 'E8888', 'E9999') and e.full_name not ilike '%- test%'
  order by e.full_name
$$;
revoke all on function public.org_roster() from public, anon;
grant execute on function public.org_roster() to authenticated;

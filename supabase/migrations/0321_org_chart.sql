-- =====================================================================
-- Cyrix KPI  ·  0321  ·  Org chart for everybody signed in
--
-- The portal's hidden /org page draws the whole organisation from the
-- employee rows HR already keeps (the user, 2 Dec: "based on the HR info we
-- have on employees can we build and auto maintain an Org Chart ... it
-- should also update as HR make changes in employee details").
--
-- Nothing is copied or scheduled: both functions read employees live, so
-- an HR edit to a manager, designation or location shows the next time the
-- page opens.
--
-- employees_read lets a person see only their own row and their manager's,
-- so the chart reads through two security definer functions that hand back
-- org fields only. No phone, email, grade, date of joining or password
-- flags. Active employee accounts only; admin, test and the known test
-- codes are left out.
--
-- Applied to Mumbai 2 Dec 2026, 10:40 PM IST (ledger row added).
--
-- Photos are a separate call (org_faces) for the cards on screen, so the
-- tree itself stays small (~1,200 short rows) instead of carrying every
-- data-URL avatar.
-- =====================================================================

create or replace function public.org_chart()
returns table (id uuid, ecode text, full_name text, designation text, department text, function_name text,
               location text, manager_id uuid, has_photo boolean)
language sql stable security definer set search_path = public as $$
  select e.id, e.ecode, e.full_name, e.designation, e.department, e.function_name::text, e.location,
         -- a manager who is not on the chart (inactive, test) is no manager here: the person becomes a top row
         case when m.id is not null then e.reporting_manager_id end,
         e.avatar is not null
  from employees e
  left join employees m on m.id = e.reporting_manager_id
        and m.is_active and m.account_type = 'employee'
        and upper(m.ecode) not in ('E6666', 'E7777', 'E8888', 'E9999') and m.full_name not ilike '%- test%'
  where auth.uid() is not null
    and e.is_active and e.account_type = 'employee'
    and upper(e.ecode) not in ('E6666', 'E7777', 'E8888', 'E9999') and e.full_name not ilike '%- test%'
  order by e.full_name
$$;
revoke all on function public.org_chart() from public, anon;
grant execute on function public.org_chart() to authenticated;

create or replace function public.org_faces(p_ids uuid[])
returns table (id uuid, avatar text)
language sql stable security definer set search_path = public as $$
  select e.id, e.avatar
  from employees e
  where auth.uid() is not null
    and e.id = any (p_ids[1:60])
    and e.is_active and e.account_type = 'employee' and e.avatar is not null
$$;
revoke all on function public.org_faces(uuid[]) from public, anon;
grant execute on function public.org_faces(uuid[]) to authenticated;

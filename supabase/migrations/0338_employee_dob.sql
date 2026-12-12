/*
  0338 — Dates of birth (the user, 12 Dec: HR's "Employee -DOB" file; the employee upload template carries a DOB
  column). For the portal birthdays (planned): only the day is ever shown, never the year or age, so the dates sit in
  their own table that nobody reads directly — not on employees, which every signed-in person can read.

  - employee_dob: one row per person; no row rules for anybody, so only these functions reach it.
  - set_employee_dobs(rows jsonb [{ecode, dob}]): HR admin or SW Admin; a code not on the roster is skipped; returns
    how many were set. A row without a date leaves the person's date as it was.
*/
create table if not exists public.employee_dob (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  dob date not null check (dob between date '1930-01-01' and current_date),
  set_by uuid references public.employees(id),
  set_at timestamptz not null default now()
);
alter table public.employee_dob enable row level security;
revoke all on public.employee_dob from anon, authenticated;

create or replace function public.set_employee_dobs(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare n integer;
begin
  if not (public.is_hr_admin() or public.is_sw_admin()) then
    raise exception 'Only HR or SW Admin can set dates of birth';
  end if;
  with src as (
    select distinct on (upper(trim(x->>'ecode'))) upper(trim(x->>'ecode')) ecode, (x->>'dob')::date dob
    from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x
    where nullif(trim(x->>'dob'), '') is not null and nullif(trim(x->>'ecode'), '') is not null
  ), up as (
    insert into public.employee_dob (employee_id, dob, set_by, set_at)
    select e.id, s.dob, public.current_employee_id(), now()
    from src s join public.employees e on upper(e.ecode) = s.ecode
    on conflict (employee_id) do update set dob = excluded.dob, set_by = excluded.set_by, set_at = excluded.set_at
      where public.employee_dob.dob is distinct from excluded.dob
    returning 1
  )
  select count(*) into n from up;
  return n;
end $$;
revoke all on function public.set_employee_dobs(jsonb) from public, anon;
grant execute on function public.set_employee_dobs(jsonb) to authenticated;

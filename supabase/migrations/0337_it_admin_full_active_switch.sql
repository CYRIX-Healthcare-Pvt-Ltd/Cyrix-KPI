-- IT Admin gets the full Active switch (the user, 9 Dec: "give IT full switch"). 0327 let IT only make an inactive
-- person active again; now IT can also make somebody inactive. Never the software administrator, the test logins
-- (as 0248) or yourself.
drop function if exists public.it_set_active(text);
create or replace function public.it_set_active(p_ecode text, p_on boolean default true)
returns boolean language plpgsql security definer set search_path to 'public' as $f$
declare
  e employees%rowtype;
begin
  if not (is_it_admin() or is_sw_admin() or is_hr_admin()) then
    raise exception 'Only IT, HR or the software administrator can change who is active';
  end if;
  select * into e from employees where upper(ecode) = upper(btrim(coalesce(p_ecode, '')));
  if not found then raise exception 'There is nobody with the code %', p_ecode; end if;
  if e.is_active = p_on then return true; end if;
  if not p_on then
    if exists (select 1 from user_roles ur where ur.employee_id = e.id and ur.role = 'sw_admin') then
      raise exception 'The software administrator is never made inactive';
    end if;
    if upper(e.ecode) in ('E6666', 'E7777', 'E8888', 'E9999') then
      raise exception 'Test logins stay active';
    end if;
    if e.id = current_employee_id() then raise exception 'You cannot make yourself inactive'; end if;
  end if;
  update employees set is_active = p_on, updated_at = now() where id = e.id;
  perform log_audit('employee', e.id, case when p_on then 'made_active' else 'made_inactive' end,
                    jsonb_build_object('by', 'it_set_active'));
  return true;
end $f$;
revoke execute on function public.it_set_active(text, boolean) from public, anon;
grant execute on function public.it_set_active(text, boolean) to authenticated;

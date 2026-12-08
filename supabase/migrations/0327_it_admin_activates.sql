-- =====================================================================
-- Cyrix KPI · 0327 · IT admins make an inactive person active again
--
-- The user, 8 Dec: "for it admins, they need option to active an inactive
-- team members". IT still writes nothing else on a record but the official
-- email (0151); this adds one more thing, turning Not active back to
-- Active. Making somebody inactive stays HR's and SW Admin's.
-- =====================================================================

create or replace function public.it_set_active(p_ecode text)
returns boolean language plpgsql security definer set search_path to 'public' as $f$
declare
  e employees%rowtype;
begin
  if not (is_it_admin() or is_sw_admin() or is_hr_admin()) then
    raise exception 'Only IT, HR or the software administrator can make somebody active';
  end if;
  select * into e from employees where upper(ecode) = upper(btrim(coalesce(p_ecode, '')));
  if not found then raise exception 'There is nobody with the code %', p_ecode; end if;
  if e.is_active then return true; end if;
  update employees set is_active = true, updated_at = now() where id = e.id;
  perform log_audit('employee', e.id, 'made_active', jsonb_build_object('by', 'it_set_active'));
  return true;
end $f$;
revoke execute on function public.it_set_active(text) from public, anon;
grant execute on function public.it_set_active(text) to authenticated;

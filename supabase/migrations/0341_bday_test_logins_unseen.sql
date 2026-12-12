/*
  0341 — A test login's birthday is seen only by test logins (the user, 12 Dec: "dont show test account bday to
  others"): Henry - Test's 12 Dec never shows on a real person's portal, and a test login's birthday morning tells
  only test logins, live or not. Test logins: E6666/E7777/E8888/E9999 or a name ending "- Test".
*/
create or replace function public.bday_test(p_ecode text) returns boolean language sql stable security definer set search_path to 'public' as $$
  select upper(coalesce(p_ecode, '')) in ('E6666', 'E7777', 'E8888', 'E9999')
      or exists (select 1 from employees e where upper(e.ecode) = upper(p_ecode) and e.full_name ~* '-\s*test\s*$')
$$;
revoke all on function public.bday_test(text) from public, anon, authenticated;

do $$
declare f text;
begin
  f := pg_get_functiondef('public.portal_birthdays()'::regprocedure);
  if position('where e.is_active and bday_on(b.dob, d)' in f) = 0 then raise exception 'portal_birthdays changed'; end if;
  execute replace(f, 'where e.is_active and bday_on(b.dob, d)',
    'where e.is_active and bday_on(b.dob, d) and (bday_test(v.ecode) or not bday_test(e.ecode))');

  f := pg_get_functiondef('public.birthday_morning()'::regprocedure);
  if position('continue when not birthdays_live() and not bday_test(c.ecode);' in f) = 0 then raise exception 'birthday_morning changed'; end if;
  execute replace(f, 'continue when not birthdays_live() and not bday_test(c.ecode);',
    'continue when (not birthdays_live() or bday_test(p.ecode)) and not bday_test(c.ecode);');
end $$;
revoke all on function public.portal_birthdays() from public, anon;
grant execute on function public.portal_birthdays() to authenticated;
revoke all on function public.birthday_morning() from public, anon, authenticated;

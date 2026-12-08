-- =====================================================================
-- KPI · 0326 · a same-day send back is open until midnight, not 11:59:59 pm
--
-- 0325 saved reopen_tm_until as 23:59:59 today. The screens (lib/lastDay.ts) read
-- reopen_tm_until as the instant after the last day, as 0273's approved requests
-- save it, so they took the last day as yesterday and locked the month
-- (E2161, E2129 on 7 Dec). Now midnight at the end of today (India), and the
-- months already sent back this way are moved to it.
-- =====================================================================

do $$
declare f text; g text;
begin
  f := pg_get_functiondef('public.return_submission(uuid, text)'::regprocedure);
  g := replace(f, '::timestamp at time zone ''Asia/Kolkata'' - interval ''1 second''', '::timestamp at time zone ''Asia/Kolkata''');
  if g = f then raise exception 'return_submission is not as expected; nothing changed'; end if;
  execute g;
end $$;

update public.kpi_submissions
   set reopen_tm_until = reopen_tm_until + interval '1 second'
 where status = 'returned' and reopen_tm_until is not null
   and to_char(reopen_tm_until at time zone 'Asia/Kolkata', 'HH24:MI:SS') = '23:59:59';

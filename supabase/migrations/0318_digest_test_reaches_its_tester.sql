/*
  0318 — A test of a draft reaches the people it was sent to even when the post is for chosen people only (the user,
  30 Nov: "why test didnt come to e8888?" — the Travel announcement was for four managers' teams, Kevin - Test was not
  in them, and 0235's audience rule hid the test from its own tester). Only while it is a draft: once published, the
  audience decides as before.
*/
do $$
declare f text;
  was text := 'and (p.audience_ids is null or current_employee_id() = any (p.audience_ids) or digest_can_edit(p.id))';
  now_ text := 'and (p.audience_ids is null or current_employee_id() = any (p.audience_ids) or digest_can_edit(p.id)'
            || ' or (p.published_at is null and current_employee_id() = any (p.testers)))';
begin
  f := pg_get_functiondef('public.digest_feed(int, timestamptz)'::regprocedure);
  if position(now_ in f) > 0 then return; end if;
  if position(was in f) = 0 then raise exception '0318: digest_feed changed'; end if;
  execute replace(f, was, now_);
end $$;

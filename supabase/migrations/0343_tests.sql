-- 0343 Speak Up — self-test. Run as a superuser after 0343. Success is: ERROR:  TEST_OK
-- Nothing it does is kept: it always ends by raising.
do $$
declare
  v_audit_before bigint;
  v_relay text;
  v_out text;
  v_j jsonb;
  v_failed boolean;
  v_fake_uid uuid := gen_random_uuid();
begin
  select count(*) into v_audit_before from audit_log;

  -- A relay secret for the duration of the test, whether or not one is set.
  if not exists (select 1 from vault.decrypted_secrets where name = 'speakup_relay_key') then
    perform vault.create_secret('test-relay-key', 'speakup_relay_key');
  end if;
  select decrypted_secret into v_relay from vault.decrypted_secrets where name = 'speakup_relay_key';

  -- Clean slate for the test.
  delete from ombuds.messages; delete from ombuds.cases;
  update ombuds.config set ombuds_uid = v_fake_uid, public_key = null, wrapped_pass = null, salt_pass = null,
                           wrapped_recovery = null, salt_recovery = null;

  -- Wrong relay key is refused.
  v_failed := false;
  begin perform public.speakup_public_key('nope'); exception when others then v_failed := true; end;
  if not v_failed then raise exception 'FAIL: wrong relay key accepted'; end if;

  -- No keys yet: create is refused and stores nothing.
  v_out := public.speakup_create_case(v_relay, 'SU-AAAA-BBBB', 'anonymous', 'QUJD', repeat('a', 64), 'QUJD', 'QUJD', null);
  if v_out <> 'not_ready' then raise exception 'FAIL: create before keys gave %', v_out; end if;
  if exists (select 1 from ombuds.cases) then raise exception 'FAIL: a case was stored before keys'; end if;

  update ombuds.config set public_key = 'UEs=';
  v_out := public.speakup_create_case(v_relay, 'SU-AAAA-BBBB', 'anonymous', 'QUJD', repeat('a', 64), 'QUJD', 'QUJD', null);
  if v_out <> 'ok' then raise exception 'FAIL: create gave %', v_out; end if;
  v_out := public.speakup_create_case(v_relay, 'SU-AAAA-BBBB', 'anonymous', 'QUJD', repeat('a', 64), 'QUJD', 'QUJD', null);
  if v_out <> 'taken' then raise exception 'FAIL: duplicate case gave %', v_out; end if;

  -- The stored hash is not the hash that was sent.
  if exists (select 1 from ombuds.cases where access_hash = repeat('a', 64)) then
    raise exception 'FAIL: access hash stored as sent';
  end if;

  -- Wrong hash reads nothing; right hash reads the thread.
  if public.speakup_read_case(v_relay, 'SU-AAAA-BBBB', repeat('b', 64)) is not null then
    raise exception 'FAIL: wrong hash read the case';
  end if;
  v_j := public.speakup_read_case(v_relay, 'SU-AAAA-BBBB', repeat('a', 64));
  if jsonb_array_length(v_j -> 'messages') <> 1 then raise exception 'FAIL: read gave %', v_j; end if;
  if not public.speakup_add_message(v_relay, 'SU-AAAA-BBBB', repeat('a', 64), 'REVG', 'REVG') then
    raise exception 'FAIL: follow-up refused';
  end if;

  -- anon and authenticated cannot touch the tables directly.
  set local role anon;
  v_failed := false;
  begin perform 1 from ombuds.cases; exception when others then v_failed := true; end;
  reset role;
  if not v_failed then raise exception 'FAIL: anon read ombuds.cases'; end if;

  -- A signed-in employee who is not the ombudsperson.
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_failed := false;
  begin perform 1 from ombuds.messages; exception when others then v_failed := true; end;
  if not v_failed then reset role; raise exception 'FAIL: authenticated read ombuds.messages'; end if;
  v_j := public.ombuds_me();
  if (v_j ->> 'is_ombuds')::boolean then reset role; raise exception 'FAIL: stranger is ombuds'; end if;
  v_failed := false;
  begin perform public.ombuds_cases(); exception when others then v_failed := true; end;
  reset role;
  if not v_failed then raise exception 'FAIL: stranger listed cases'; end if;

  -- The ombudsperson.
  perform set_config('request.jwt.claims', json_build_object('sub', v_fake_uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_j := public.ombuds_cases();
  if jsonb_array_length(v_j) <> 1 then reset role; raise exception 'FAIL: ombuds cases %', v_j; end if;
  perform public.ombuds_reply('SU-AAAA-BBBB', 'UkVQTFk=', 'UkVQTFk=');
  v_failed := false;
  begin perform public.ombuds_set_keys('x', 'x', 'x', 'x', 'x'); exception when others then v_failed := true; end;
  reset role;
  if not v_failed then raise exception 'FAIL: keys could be replaced'; end if;
  if (select status from ombuds.cases where case_no = 'SU-AAAA-BBBB') <> 'waiting' then
    raise exception 'FAIL: reply did not set waiting';
  end if;

  if (select count(*) from audit_log) <> v_audit_before then raise exception 'FAIL: audit_log was written'; end if;

  raise exception 'TEST_OK';
end $$;

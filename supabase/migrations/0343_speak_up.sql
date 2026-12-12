-- =====================================================================
-- Cyrix KPI  ·  0343  ·  Speak Up: concerns to the ombudsperson, sealed
--
-- Adrian (12 Dec 2026): staff raise a concern with the ombudsperson, named
-- or anonymous. Only the ombudsperson can read it; for an anonymous one,
-- nobody can tell who sent it. Design: cyrix-platform
-- docs/superpowers/specs/2026-12-12-speak-up-ombudsperson-design.md
--
-- Every message arrives already sealed in the sender's browser to a key
-- this database never sees, so nothing here, and nobody with access to
-- it, can read a concern. What the database can and must not hold:
--   * no column names an employee, a session or an internet address;
--   * dates only (a timestamp could be lined up with other activity);
--   * no audit_log, notification or module rows from anything here.
--
--   ombuds.config     one row: which auth user is the ombudsperson, where the
--                     new-case email goes, the public key and the private key
--                     wrapped twice (passphrase, recovery code)
--   ombuds.cases      one per concern
--   ombuds.messages   the sealed thread
--
-- The schema is not exposed to the API and has RLS on with no policy.
-- Two kinds of door, both security definer in public:
--   speakup_*  for the portal's /api/speak-up relay, which proves itself
--              with the vault secret speakup_relay_key (set by hand)
--   ombuds_*   for the signed-in ombudsperson account only
-- =====================================================================
set lock_timeout = '5s';

create schema if not exists ombuds;
revoke all on schema ombuds from public, anon, authenticated;

create table if not exists ombuds.config (
  id               int primary key default 1 check (id = 1),
  ombuds_uid       uuid,
  notify_to        text,
  public_key       text,
  wrapped_pass     text,
  salt_pass        text,
  wrapped_recovery text,
  salt_recovery    text,
  updated_on       date
);
insert into ombuds.config (id) values (1) on conflict do nothing;

create table if not exists ombuds.cases (
  id                  uuid primary key default gen_random_uuid(),
  case_no             text not null unique,
  kind                text not null check (kind in ('named', 'anonymous')),
  reporter_public_key text not null,
  access_hash         text not null,
  status              text not null default 'new' check (status in ('new', 'open', 'waiting', 'closed')),
  received_on         date not null default current_date,
  closed_on           date
);

create table if not exists ombuds.messages (
  id                uuid primary key default gen_random_uuid(),
  case_id           uuid not null references ombuds.cases(id) on delete cascade,
  seq               int not null,
  author            text not null check (author in ('reporter', 'ombuds')),
  sealed            text not null,
  sealed_copy       text,             -- the author's own copy, sealed to their own key, so they can re-read it
  stamp             text,
  sent_on           date not null default current_date,
  unique (case_id, seq)
);

alter table ombuds.config   enable row level security;
alter table ombuds.cases    enable row level security;
alter table ombuds.messages enable row level security;
revoke all on all tables in schema ombuds from public, anon, authenticated;

-- ---------------------------------------------------------------- helpers

create or replace function ombuds.relay_ok(p_key text)
returns boolean language sql stable security definer set search_path = ombuds, public as $$
  select coalesce(p_key, '') <> ''
     and p_key = (select decrypted_secret from vault.decrypted_secrets where name = 'speakup_relay_key' limit 1)
$$;

create or replace function ombuds.hash(p text)
returns text language sql immutable as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

create or replace function ombuds.is_ombuds()
returns boolean language sql stable security definer set search_path = ombuds, public as $$
  select auth.uid() is not null and auth.uid() = (select ombuds_uid from ombuds.config where id = 1)
$$;

create or replace function ombuds.next_seq(p_case uuid)
returns int language sql stable as $$
  select coalesce(max(seq), 0) + 1 from ombuds.messages where case_id = p_case
$$;

revoke all on all functions in schema ombuds from public, anon, authenticated;

-- ---------------------------------------------------------------- relay doors

create or replace function public.speakup_public_key(p_relay text)
returns text language plpgsql stable security definer set search_path = ombuds, public as $$
begin
  if not ombuds.relay_ok(p_relay) then raise exception 'refused' using errcode = '42501'; end if;
  return (select public_key from ombuds.config where id = 1);
end $$;

create or replace function public.speakup_create_case(
  p_relay text, p_case_no text, p_kind text, p_reporter_pk text, p_access_hash text, p_sealed text, p_sealed_copy text,
  p_stamp text)
returns text language plpgsql security definer set search_path = ombuds, public as $$
declare v_id uuid;
begin
  if not ombuds.relay_ok(p_relay) then raise exception 'refused' using errcode = '42501'; end if;
  if (select public_key from ombuds.config where id = 1) is null then return 'not_ready'; end if;
  if exists (select 1 from ombuds.cases where case_no = p_case_no) then return 'taken'; end if;
  insert into ombuds.cases (case_no, kind, reporter_public_key, access_hash)
  values (p_case_no, p_kind, p_reporter_pk, ombuds.hash(p_access_hash))
  returning id into v_id;
  insert into ombuds.messages (case_id, seq, author, sealed, sealed_copy, stamp)
  values (v_id, 1, 'reporter', p_sealed, p_sealed_copy, p_stamp);
  return 'ok';
end $$;

create or replace function public.speakup_read_case(p_relay text, p_case_no text, p_access_hash text)
returns jsonb language plpgsql stable security definer set search_path = ombuds, public as $$
declare c ombuds.cases%rowtype;
begin
  if not ombuds.relay_ok(p_relay) then raise exception 'refused' using errcode = '42501'; end if;
  select * into c from ombuds.cases where case_no = p_case_no and access_hash = ombuds.hash(p_access_hash);
  if not found then return null; end if;
  return jsonb_build_object(
    'status', c.status,
    'received_on', c.received_on,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('seq', m.seq, 'author', m.author, 'sealed', m.sealed,
                                          'sealed_copy', case when m.author = 'reporter' then m.sealed_copy end,
                                          'sent_on', m.sent_on)
                       order by m.seq)
      from ombuds.messages m where m.case_id = c.id), '[]'::jsonb));
end $$;

create or replace function public.speakup_add_message(
  p_relay text, p_case_no text, p_access_hash text, p_sealed text, p_sealed_copy text)
returns boolean language plpgsql security definer set search_path = ombuds, public as $$
declare c ombuds.cases%rowtype;
begin
  if not ombuds.relay_ok(p_relay) then raise exception 'refused' using errcode = '42501'; end if;
  select * into c from ombuds.cases
   where case_no = p_case_no and access_hash = ombuds.hash(p_access_hash) for update;
  if not found then return false; end if;
  insert into ombuds.messages (case_id, seq, author, sealed, sealed_copy)
  values (c.id, ombuds.next_seq(c.id), 'reporter', p_sealed, p_sealed_copy);
  update ombuds.cases set status = case when status in ('waiting', 'closed') then 'open' else status end,
                          closed_on = null
   where id = c.id;
  return true;
end $$;

-- Where the new-case email goes. Asked by the speak-up-mail edge function (service role) with the relay
-- secret it was handed, so the function needs no copy of the secret of its own.
create or replace function public.speakup_notify_to(p_relay text)
returns text language plpgsql stable security definer set search_path = ombuds, public as $$
begin
  if not ombuds.relay_ok(p_relay) then raise exception 'refused' using errcode = '42501'; end if;
  return (select notify_to from ombuds.config where id = 1);
end $$;
revoke all on function public.speakup_notify_to(text) from public, anon, authenticated;
grant execute on function public.speakup_notify_to(text) to service_role;

-- The named sender's name and code, asked with their own token, used once to build the sealed stamp.
create or replace function public.speakup_whoami()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', e.full_name, 'ecode', e.ecode)
  from employees e where e.id = current_employee_id() and e.is_active
$$;

revoke all on function public.speakup_public_key(text) from public;
revoke all on function public.speakup_create_case(text, text, text, text, text, text, text, text) from public;
revoke all on function public.speakup_read_case(text, text, text) from public;
revoke all on function public.speakup_add_message(text, text, text, text, text) from public;
revoke all on function public.speakup_whoami() from public, anon;
grant execute on function public.speakup_public_key(text) to anon, authenticated;
grant execute on function public.speakup_create_case(text, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.speakup_read_case(text, text, text) to anon, authenticated;
grant execute on function public.speakup_add_message(text, text, text, text, text) to anon, authenticated;
grant execute on function public.speakup_whoami() to authenticated;

-- ---------------------------------------------------------------- ombudsperson doors

create or replace function public.ombuds_me()
returns jsonb language plpgsql stable security definer set search_path = ombuds, public as $$
declare c ombuds.config%rowtype;
begin
  if not ombuds.is_ombuds() then return jsonb_build_object('is_ombuds', false); end if;
  select * into c from ombuds.config where id = 1;
  return jsonb_build_object(
    'is_ombuds', true, 'set_up', c.public_key is not null, 'public_key', c.public_key,
    'wrapped_pass', c.wrapped_pass, 'salt_pass', c.salt_pass,
    'wrapped_recovery', c.wrapped_recovery, 'salt_recovery', c.salt_recovery);
end $$;

create or replace function public.ombuds_set_keys(
  p_public_key text, p_wrapped_pass text, p_salt_pass text, p_wrapped_recovery text, p_salt_recovery text)
returns void language plpgsql security definer set search_path = ombuds, public as $$
begin
  if not ombuds.is_ombuds() then raise exception 'refused' using errcode = '42501'; end if;
  if (select public_key from ombuds.config where id = 1) is not null then
    raise exception 'Keys are already set up' using errcode = '42501';
  end if;
  update ombuds.config set public_key = p_public_key, wrapped_pass = p_wrapped_pass, salt_pass = p_salt_pass,
         wrapped_recovery = p_wrapped_recovery, salt_recovery = p_salt_recovery, updated_on = current_date
   where id = 1;
end $$;

create or replace function public.ombuds_cases()
returns jsonb language plpgsql stable security definer set search_path = ombuds, public as $$
begin
  if not ombuds.is_ombuds() then raise exception 'refused' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'case_no', c.case_no, 'kind', c.kind, 'status', c.status, 'received_on', c.received_on,
             'closed_on', c.closed_on,
             'last_author', (select m.author from ombuds.messages m where m.case_id = c.id order by m.seq desc limit 1),
             'messages', (select count(*) from ombuds.messages m where m.case_id = c.id))
           order by (c.status = 'closed'), (c.status <> 'new'), c.received_on desc, c.case_no)
    from ombuds.cases c), '[]'::jsonb);
end $$;

create or replace function public.ombuds_case(p_case_no text)
returns jsonb language plpgsql stable security definer set search_path = ombuds, public as $$
declare c ombuds.cases%rowtype;
begin
  if not ombuds.is_ombuds() then raise exception 'refused' using errcode = '42501'; end if;
  select * into c from ombuds.cases where case_no = p_case_no;
  if not found then return null; end if;
  return jsonb_build_object(
    'case_no', c.case_no, 'kind', c.kind, 'status', c.status, 'received_on', c.received_on,
    'reporter_public_key', c.reporter_public_key,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('seq', m.seq, 'author', m.author, 'sealed', m.sealed,
                                          'sealed_copy', case when m.author = 'ombuds' then m.sealed_copy end, 'stamp', m.stamp,
                                          'sent_on', m.sent_on) order by m.seq)
      from ombuds.messages m where m.case_id = c.id), '[]'::jsonb));
end $$;

create or replace function public.ombuds_reply(p_case_no text, p_sealed text, p_sealed_copy text)
returns void language plpgsql security definer set search_path = ombuds, public as $$
declare c ombuds.cases%rowtype;
begin
  if not ombuds.is_ombuds() then raise exception 'refused' using errcode = '42501'; end if;
  select * into c from ombuds.cases where case_no = p_case_no for update;
  if not found then raise exception 'No such case'; end if;
  insert into ombuds.messages (case_id, seq, author, sealed, sealed_copy)
  values (c.id, ombuds.next_seq(c.id), 'ombuds', p_sealed, p_sealed_copy);
  update ombuds.cases set status = 'waiting', closed_on = null where id = c.id;
end $$;

create or replace function public.ombuds_set_status(p_case_no text, p_status text)
returns void language plpgsql security definer set search_path = ombuds, public as $$
begin
  if not ombuds.is_ombuds() then raise exception 'refused' using errcode = '42501'; end if;
  if p_status not in ('open', 'waiting', 'closed') then raise exception 'Unknown status'; end if;
  update ombuds.cases set status = p_status,
         closed_on = case when p_status = 'closed' then current_date else null end
   where case_no = p_case_no;
end $$;

revoke all on function public.ombuds_me() from public, anon;
revoke all on function public.ombuds_set_keys(text, text, text, text, text) from public, anon;
revoke all on function public.ombuds_cases() from public, anon;
revoke all on function public.ombuds_case(text) from public, anon;
revoke all on function public.ombuds_reply(text, text, text) from public, anon;
revoke all on function public.ombuds_set_status(text, text) from public, anon;
grant execute on function public.ombuds_me() to authenticated;
grant execute on function public.ombuds_set_keys(text, text, text, text, text) to authenticated;
grant execute on function public.ombuds_cases() to authenticated;
grant execute on function public.ombuds_case(text) to authenticated;
grant execute on function public.ombuds_reply(text, text, text) to authenticated;
grant execute on function public.ombuds_set_status(text, text) to authenticated;

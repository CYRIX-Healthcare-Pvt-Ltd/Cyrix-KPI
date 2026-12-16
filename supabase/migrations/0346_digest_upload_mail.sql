-- 0346 Digest Upload: mail the people who have not uploaded (the user, 14 Dec: "send mail option also, next to remind").
-- The first press sends the request; each later press is Reminder 1, 2, ... (only those still missing at that moment).
-- Once a day per post, while it is open. Never to the directors E1, E2, E3 ("hope mail wont go to director").
-- The mails wait in digest_upload_mail_out; upload-mail (pg_cron every minute, the push key) sends about 25 a minute
-- from notifications@cyrix.in, skipping anybody who uploaded in the meantime.

create table if not exists public.digest_upload_mailings (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.digest_posts(id) on delete cascade,
  seq integer not null,                      -- 0 = the request, 1.. = Reminder n
  sent_by uuid references public.employees(id),
  created_at timestamptz not null default now(),
  unique (post_id, seq)
);
create table if not exists public.digest_upload_mail_out (
  id uuid primary key default gen_random_uuid(),
  mailing_id uuid not null references public.digest_upload_mailings(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  email text,
  sent_at timestamptz,
  claimed_at timestamptz,
  error text
);
create index if not exists digest_upload_mail_out_wait on public.digest_upload_mail_out (claimed_at) where sent_at is null and error is null;
alter table public.digest_upload_mailings enable row level security;
alter table public.digest_upload_mail_out enable row level security;
revoke all on public.digest_upload_mailings, public.digest_upload_mail_out from anon, authenticated;

-- Where the post's mails stand: how many mails so far, the last one, how many it sent / is still sending.
create or replace function public.digest_upload_mail_status(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not (digest_can_edit(p_id) or coalesce(is_sw_admin(), false)) then null else (
    select jsonb_build_object(
      'count', (select count(*) from digest_upload_mailings where post_id = p_id),
      'last_seq', m.seq, 'last_at', m.created_at,
      'sent', (select count(*) from digest_upload_mail_out o where o.mailing_id = m.id and o.sent_at is not null),
      'waiting', (select count(*) from digest_upload_mail_out o where o.mailing_id = m.id and o.sent_at is null and o.error is null),
      'failed', (select count(*) from digest_upload_mail_out o where o.mailing_id = m.id and o.error is not null),
      'today', (m.created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date)
    from (select null) x left join lateral (
      select * from digest_upload_mailings where post_id = p_id order by seq desc limit 1) m on true) end;
$$;

-- Queue one mail to everybody it was sent to who has not uploaded yet; how many, and which mail it is.
create or replace function public.digest_upload_mail(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s integer; m uuid; n integer;
begin
  if not exists (select 1 from digest_posts where id = p_id and kind = 'upload' and published_at is not null and deleted_at is null and digest_can_edit(id)) then
    raise exception 'Only whoever posted it, once it is out';
  end if;
  if (select closes_at from digest_posts where id = p_id) <= now() then raise exception 'This upload has closed'; end if;
  perform 1 from digest_posts where id = p_id for update;
  if exists (select 1 from digest_upload_mailings where post_id = p_id
              and (created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date) then
    raise exception 'Already mailed today. Mail again tomorrow.';
  end if;
  select coalesce(max(seq) + 1, 0) into s from digest_upload_mailings where post_id = p_id;
  insert into digest_upload_mailings (post_id, seq, sent_by) values (p_id, s, current_employee_id()) returning id into m;
  insert into digest_upload_mail_out (mailing_id, employee_id, email)
  select m, e.id, nullif(btrim(e.work_email), '') from employees e
  where e.is_active and upper(e.ecode) not in ('E1', 'E2', 'E3')
    and not exists (select 1 from digest_uploads u where u.post_id = p_id and u.employee_id = e.id)
    and coalesce((select e.id = any (a.audience_ids) from digest_posts a where a.id = p_id and a.audience_ids is not null), e.account_type = 'employee');
  get diagnostics n = row_count;
  if n = 0 then delete from digest_upload_mailings where id = m; raise exception 'Everybody has uploaded'; end if;
  return jsonb_build_object('seq', s, 'n', n);
end $$;

-- For upload-mail only (service role): claim up to p_limit waiting mails, skipping those who uploaded meanwhile.
create or replace function public.digest_upload_mail_claim(p_limit integer default 25)
returns table (id uuid, email text, first_name text, seq integer, post_id uuid, title text, closes_at timestamptz, posted_as text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  -- Uploaded since the press, or the post was taken down or closed: not sent.
  update digest_upload_mail_out o set error = 'Not needed any more'
  from digest_upload_mailings g join digest_posts p on p.id = g.post_id
  where o.mailing_id = g.id and o.sent_at is null and o.error is null
    and (p.deleted_at is not null or p.closes_at <= now()
         or exists (select 1 from digest_uploads u where u.post_id = p.id and u.employee_id = o.employee_id));
  return query
  with c as (
    select o.id from digest_upload_mail_out o
    where o.sent_at is null and o.error is null and (o.claimed_at is null or o.claimed_at < now() - interval '10 minutes')
    order by o.id limit greatest(1, least(coalesce(p_limit, 25), 100))
    for update skip locked
  ), u as (
    update digest_upload_mail_out o set claimed_at = now() from c where o.id = c.id returning o.*
  )
  select u.id, u.email, split_part(e.full_name, ' ', 1), g.seq, p.id, p.title, p.closes_at, p.posted_as
  from u join digest_upload_mailings g on g.id = u.mailing_id join digest_posts p on p.id = g.post_id join employees e on e.id = u.employee_id;
end $$;

create or replace function public.digest_upload_mail_done(p_id uuid, p_error text default null)
returns void language sql security definer set search_path = public as $$
  update digest_upload_mail_out set sent_at = case when p_error is null then now() end, error = p_error where id = p_id;
$$;

revoke all on function public.digest_upload_mail_claim(integer), public.digest_upload_mail_done(uuid, text) from public, anon, authenticated;
grant execute on function public.digest_upload_mail_claim(integer), public.digest_upload_mail_done(uuid, text) to service_role;
revoke all on function public.digest_upload_mail(uuid), public.digest_upload_mail_status(uuid) from public, anon;
grant execute on function public.digest_upload_mail(uuid), public.digest_upload_mail_status(uuid) to authenticated;

-- Every minute, only when something waits (no call otherwise).
create or replace function public.digest_upload_mail_call()
returns bigint language sql security definer set search_path = public as $$
  select net.http_post(
    url     := 'https://ejtylrqwvxatbrifksbb.supabase.co/functions/v1/upload-mail',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-key', (select decrypted_secret from vault.decrypted_secrets where name = 'push_reminder_key')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 120000)
  where exists (select 1 from digest_upload_mail_out where sent_at is null and error is null);
$$;
revoke all on function public.digest_upload_mail_call() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'upload-mail';
select cron.schedule('upload-mail', '* * * * *', $$select public.digest_upload_mail_call()$$);

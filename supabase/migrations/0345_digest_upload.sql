-- 0345 Digest "Upload" (the user, 14 Dec: "1000 emp have filled insurance form and scanned ... hr can download
-- it zip file ... ecode - name"; "each employee uploads their own"; "test logins first"). A post HR makes once;
-- each person sends their own file (PDF or photo, 10 MB) until it closes, can replace it; only whoever may edit
-- the post sees the files, as a ZIP of "E1234 - Name.pdf". The Upload pill shows to test logins only for now.

alter table public.digest_posts drop constraint digest_posts_kind_check;
alter table public.digest_posts add constraint digest_posts_kind_check check (kind = any (array['news','meeting','poll','announcement','alert','notice','vacancy','form','video','quiz','upload']));

create table if not exists public.digest_uploads (
  post_id uuid not null references public.digest_posts(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  path text not null,
  file_name text not null,
  size_bytes integer not null,
  uploaded_at timestamptz not null default now(),
  primary key (post_id, employee_id)
);
alter table public.digest_uploads enable row level security;
revoke all on public.digest_uploads from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('digest-files', 'digest-files', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- The post is an open Upload this person can see (as digest_feed decides).
create or replace function public.digest_upload_open(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from digest_posts p
    where p.id = p_id and p.kind = 'upload' and p.deleted_at is null and current_employee_id() is not null
      and (p.published_at is not null or current_employee_id() = any (p.testers))
      and (p.audience_ids is null or current_employee_id() = any (p.audience_ids) or current_employee_id() = any (p.testers))
      and (p.closes_at is null or p.closes_at > now()))
$$;

-- Files sit at <post>/<employee>/<name>: each person writes and reads only their own; whoever may edit the post reads all.
create policy digest_files_put on storage.objects for insert to authenticated
  with check (bucket_id = 'digest-files' and (storage.foldername(name))[2] = current_employee_id()::text
              and digest_upload_open(((storage.foldername(name))[1])::uuid));
create policy digest_files_drop on storage.objects for delete to authenticated
  using (bucket_id = 'digest-files' and (storage.foldername(name))[2] = current_employee_id()::text);
create policy digest_files_read on storage.objects for select to authenticated
  using (bucket_id = 'digest-files' and ((storage.foldername(name))[2] = current_employee_id()::text
         or digest_can_edit(((storage.foldername(name))[1])::uuid) or is_sw_admin()));

create or replace function public.digest_set_upload(p_id uuid, p_closes_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from digest_posts where id = p_id and kind = 'upload' and deleted_at is null and digest_can_edit(id)) then
    raise exception 'Only whoever posted it can change it';
  end if;
  if p_closes_at is null then raise exception 'Choose when it closes'; end if;
  update digest_posts set closes_at = p_closes_at where id = p_id;
end $$;

-- Mine: the file I sent, or nothing.
create or replace function public.digest_upload_mine(p_id uuid)
returns table (path text, file_name text, size_bytes integer, uploaded_at timestamptz, closes_at timestamptz)
language sql stable security definer set search_path = public as $$
  select u.path, u.file_name, u.size_bytes, u.uploaded_at, p.closes_at
  from digest_posts p left join digest_uploads u on u.post_id = p.id and u.employee_id = current_employee_id()
  where p.id = p_id and p.kind = 'upload' and p.deleted_at is null
$$;

-- After the file is stored: recorded as mine (a new one replaces the old; the old path is returned to remove).
create or replace function public.digest_upload_save(p_id uuid, p_path text, p_name text, p_size integer)
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := current_employee_id(); old text;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if not digest_upload_open(p_id) then raise exception 'This upload has closed'; end if;
  if p_path is null or split_part(p_path, '/', 1) <> p_id::text or split_part(p_path, '/', 2) <> me::text then
    raise exception 'That file is not yours';
  end if;
  if p_size is null or p_size <= 0 or p_size > 10485760 then raise exception 'The file must be under 10 MB'; end if;
  select path into old from digest_uploads where post_id = p_id and employee_id = me;
  insert into digest_uploads (post_id, employee_id, path, file_name, size_bytes)
  values (p_id, me, p_path, left(coalesce(nullif(btrim(p_name), ''), 'file'), 200), p_size)
  on conflict (post_id, employee_id) do update set path = excluded.path, file_name = excluded.file_name,
    size_bytes = excluded.size_bytes, uploaded_at = now();
  return case when old is distinct from p_path then old end;
end $$;

-- For whoever may edit the post: everybody it was sent to, with their file or none.
create or replace function public.digest_upload_list(p_id uuid)
returns table (ecode text, full_name text, department text, path text, file_name text, size_bytes integer, uploaded_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from digest_posts where id = p_id and kind = 'upload' and (digest_can_edit(id) or is_sw_admin())) then
    raise exception 'Only whoever posted it';
  end if;
  return query
  select e.ecode, e.full_name, e.department, u.path, u.file_name, u.size_bytes, u.uploaded_at
  from employees e
  left join digest_uploads u on u.post_id = p_id and u.employee_id = e.id
  where u.path is not null
     or (e.is_active and coalesce(
          (select e.id = any (a.testers) from digest_posts a where a.id = p_id and a.published_at is null and cardinality(a.testers) > 0),
          (select e.id = any (a.audience_ids) from digest_posts a where a.id = p_id and a.audience_ids is not null),
          e.account_type = 'employee'))
  order by e.ecode;
end $$;

-- One bell to everybody it was sent to who has not uploaded yet; how many.
create or replace function public.digest_upload_remind(p_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare m uuid; t text; dk text; n integer;
begin
  if not exists (select 1 from digest_posts where id = p_id and kind = 'upload' and published_at is not null and deleted_at is null and digest_can_edit(id)) then
    raise exception 'Only whoever posted it, once it is out';
  end if;
  if not digest_upload_open(p_id) and (select closes_at from digest_posts where id = p_id) <= now() then
    raise exception 'This upload has closed';
  end if;
  select title, posted_as into t, dk from digest_posts where id = p_id;
  insert into push_messages (kind, title, body, url, target, sent_by, sent_as)
  values ('manual', left('Upload your file: ' || t, 80), 'Open it on the home page and upload yours.', '/kpi/digest',
          jsonb_build_object('kind', 'digest', 'post', p_id), current_employee_id(), dk)
  returning id into m;
  insert into push_inbox (message_id, employee_id)
  select m, x.id from (
    select e.id from employees e
    where e.is_active and not exists (select 1 from digest_uploads u where u.post_id = p_id and u.employee_id = e.id)
      and coalesce((select e.id = any (a.audience_ids) from digest_posts a where a.id = p_id and a.audience_ids is not null), e.account_type = 'employee')) x;
  get diagnostics n = row_count;
  if n = 0 then delete from push_messages where id = m; end if;
  return n;
end $$;

create or replace function public.digest_last_day(p_kind text, p_show_until date, p_apply_by date, p_closes_at timestamptz)
returns date language sql immutable as $$
  select case p_kind
           when 'vacancy' then p_apply_by
           when 'poll' then (p_closes_at at time zone 'Asia/Kolkata')::date
           when 'form' then (p_closes_at at time zone 'Asia/Kolkata')::date
           when 'quiz' then (p_closes_at at time zone 'Asia/Kolkata')::date
           when 'upload' then (p_closes_at at time zone 'Asia/Kolkata')::date
           else p_show_until
         end
$$;

-- digest_feed and digest_ended: an Upload ends when it closes, as a form does.
CREATE OR REPLACE FUNCTION public.digest_ended(p_kind text, p_meet_at timestamp with time zone, p_meet_minutes integer, p_show_until date, p_apply_by date, p_closes_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select case
    when p_kind = 'meeting' then p_meet_at is not null and p_meet_at + make_interval(mins => coalesce(p_meet_minutes, 60)) <= now()
    when p_kind in ('poll', 'form', 'quiz', 'upload') then p_closes_at is not null and p_closes_at <= now()
    else coalesce(digest_last_day(p_kind, p_show_until, p_apply_by, p_closes_at), 'infinity'::date) < (now() at time zone 'Asia/Kolkata')::date
  end
$function$
;

CREATE OR REPLACE FUNCTION public.digest_feed(p_limit integer DEFAULT 20, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(id uuid, kind text, title text, body text, image_url text, color text, meet_at timestamp with time zone, meet_minutes integer, meet_link text, meet_place text, posted_as text, author text, created_at timestamp with time zone, likes integer, liked boolean, comments integer, vac_location text, apply_by date, apply_link text, has_link boolean, join_early integer, video_id text, is_test boolean, pdf_url text, pdf_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.id, p.kind, p.title, p.body, p.image_url, p.color,
         p.meet_at, p.meet_minutes,
         -- The link itself only from 15 minutes before the start (0182); has_link says one is set.
         case when p.meet_at - make_interval(mins => p.join_early) <= now() or p.published_at is null then p.meet_link end,
         p.meet_place,
         p.posted_as, e.full_name, coalesce(p.published_at, p.created_at),
         (select count(*)::int from digest_likes l where l.post_id = p.id),
         exists (select 1 from digest_likes l where l.post_id = p.id and l.employee_id = current_employee_id()),
         (select count(*)::int from digest_comments c where c.post_id = p.id and c.deleted_at is null),
         p.vac_location, p.apply_by, p.apply_link,
         p.meet_link is not null,
         p.join_early, p.video_id,
         p.published_at is null,
         p.pdf_url, p.pdf_name
  from digest_posts p left join employees e on e.id = p.posted_by
  where p.deleted_at is null and current_employee_id() is not null
    -- Published only: a draft is the posting desk's alone (0182).
    -- A test of a draft (0187) reaches only the people it was sent to.
    and (p.published_at is not null or current_employee_id() = any (p.testers))
    -- Sent to chosen people (0235): theirs, and the posting desk's.
    and (p.audience_ids is null or current_employee_id() = any (p.audience_ids) or digest_can_edit(p.id) or (p.published_at is null and current_employee_id() = any (p.testers)))
    and (p_before is null or coalesce(p.published_at, p.created_at) < p_before)
    -- Shown until its last day, when it has one: Show until (0177), and for a
    -- vacancy its Apply by, for a poll the day it closes (0178).
    and (p.kind not in ('poll', 'form', 'quiz', 'upload') or p.closes_at is null or p.closes_at > now())
    and coalesce(digest_last_day(p.kind, p.show_until, p.apply_by, p.closes_at), 'infinity'::date)
        >= (now() at time zone 'Asia/Kolkata')::date
    -- A meeting, once it is over (0179).
    and (p.kind <> 'meeting' or p.meet_at is null
         or p.meet_at + make_interval(mins => coalesce(p.meet_minutes, 60)) > now())
  order by p.published_at is null desc, coalesce(p.published_at, p.created_at) desc
  limit greatest(1, least(coalesce(p_limit, 20), 50))
$function$
;
revoke all on function public.digest_upload_open(uuid), public.digest_set_upload(uuid, timestamptz), public.digest_upload_mine(uuid),
  public.digest_upload_save(uuid, text, text, integer), public.digest_upload_list(uuid), public.digest_upload_remind(uuid) from public, anon;
grant execute on function public.digest_upload_open(uuid), public.digest_set_upload(uuid, timestamptz), public.digest_upload_mine(uuid),
  public.digest_upload_save(uuid, text, text, integer), public.digest_upload_list(uuid), public.digest_upload_remind(uuid) to authenticated;

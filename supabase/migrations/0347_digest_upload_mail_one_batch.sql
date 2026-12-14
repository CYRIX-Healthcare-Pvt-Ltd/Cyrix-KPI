-- 0347 Digest Upload mail: one batch at a time (14 Dec). A batch of 25 at 2 s apart could run past the minute, so the
-- next minute's call began beside it and the two together could pass Microsoft's 30 a minute. Now a claim returns
-- nothing while an earlier batch is still sending (claimed in the last 2 minutes, not finished); upload-mail sends 20,
-- one second apart (about 20 a minute).

create or replace function public.digest_upload_mail_claim(p_limit integer default 20)
returns table (id uuid, email text, first_name text, seq integer, post_id uuid, title text, closes_at timestamptz, posted_as text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  -- Only one claimer at a time; a batch still sending holds the next back.
  if not pg_try_advisory_xact_lock(hashtext('digest_upload_mail_claim')) then return; end if;
  if exists (select 1 from digest_upload_mail_out o where o.sent_at is null and o.error is null
              and o.claimed_at > now() - interval '2 minutes') then return; end if;
  update digest_upload_mail_out o set error = 'Not needed any more'
  from digest_upload_mailings g join digest_posts p on p.id = g.post_id
  where o.mailing_id = g.id and o.sent_at is null and o.error is null
    and (p.deleted_at is not null or p.closes_at <= now()
         or exists (select 1 from digest_uploads u where u.post_id = p.id and u.employee_id = o.employee_id));
  return query
  with c as (
    select o.id from digest_upload_mail_out o
    where o.sent_at is null and o.error is null and (o.claimed_at is null or o.claimed_at < now() - interval '10 minutes')
    order by o.id limit greatest(1, least(coalesce(p_limit, 20), 25))
    for update skip locked
  ), u as (
    update digest_upload_mail_out o set claimed_at = now() from c where o.id = c.id returning o.*
  )
  select u.id, u.email, split_part(e.full_name, ' ', 1), g.seq, p.id, p.title, p.closes_at, p.posted_as
  from u join digest_upload_mailings g on g.id = u.mailing_id join digest_posts p on p.id = g.post_id join employees e on e.id = u.employee_id;
end $$;
revoke all on function public.digest_upload_mail_claim(integer) from public, anon, authenticated;
grant execute on function public.digest_upload_mail_claim(integer) to service_role;

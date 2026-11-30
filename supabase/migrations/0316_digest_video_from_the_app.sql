/*
  0316 — A Video post can play a video kept with the Platform on Vercel (app.cyrix.in/videos/…), as well as a YouTube
  one (the user, 30 Nov: "no direct upload?" … "ya go with option 2"): no database or Storage load. video_id holds
  either the 11-character YouTube id or the path /videos/<name>.mp4|webm; the apps tell them apart by the leading /.
  Who watched how far works the same (digest_video_progress).
*/
alter table digest_posts drop constraint if exists digest_posts_video_check;
alter table digest_posts add constraint digest_posts_video_check
  check (video_id is null or video_id ~ '^[A-Za-z0-9_-]{11}$' or video_id ~ '^/videos/[A-Za-z0-9._-]+\.(mp4|webm)$');

create or replace function digest_set_video(p_id uuid, p_video_id text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_video_id, '') !~ '^[A-Za-z0-9_-]{11}$' and coalesce(p_video_id, '') !~ '^/videos/[A-Za-z0-9._-]+\.(mp4|webm)$' then
    raise exception 'That is not a YouTube or app.cyrix.in/videos link';
  end if;
  update digest_posts set video_id = p_video_id where id = p_id and kind = 'video' and digest_can_edit(id);
  if not found then raise exception 'Only the desks that can edit it'; end if;
end $$;
revoke all on function digest_set_video(uuid, text) from public, anon;
grant execute on function digest_set_video(uuid, text) to authenticated;

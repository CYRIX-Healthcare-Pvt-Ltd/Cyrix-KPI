/*
  0317 — An announcement (or news, alert, notice, vacancy) can carry a video too (the user, 30 Nov: "it is announcement
  isnt? but need video link support also"). digest_set_video no longer needs a Video post; on those kinds an empty link
  takes the video off. A Video post still needs one.
*/
create or replace function digest_set_video(p_id uuid, p_video_id text)
returns void
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  select kind into k from digest_posts where id = p_id;
  if k is null or k not in ('video', 'news', 'announcement', 'alert', 'notice', 'vacancy') then raise exception 'This kind of post cannot carry a video'; end if;
  if nullif(btrim(coalesce(p_video_id, '')), '') is null then
    if k = 'video' then raise exception 'A video post needs its video link'; end if;
    update digest_posts set video_id = null where id = p_id and digest_can_edit(id);
  else
    if p_video_id !~ '^[A-Za-z0-9_-]{11}$' and p_video_id !~ '^/videos/[A-Za-z0-9._-]+\.(mp4|webm)$' then
      raise exception 'That is not a YouTube or app.cyrix.in/videos link';
    end if;
    update digest_posts set video_id = p_video_id where id = p_id and digest_can_edit(id);
  end if;
  if not found then raise exception 'Only the desks that can edit it'; end if;
end $$;
revoke all on function digest_set_video(uuid, text) from public, anon;
grant execute on function digest_set_video(uuid, text) to authenticated;

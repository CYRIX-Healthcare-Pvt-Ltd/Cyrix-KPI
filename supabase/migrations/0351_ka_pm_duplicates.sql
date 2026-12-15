-- 0351: a Schedule Id twice in one PM file stopped the upload (16 Dec); the last row of each is kept.
/** KL PM.xlsx, uploaded in BEMMP by the KL project team (as TM-KL), in parts of 5000: [{s, c, b, st, u}] = Schedule Id, CYR ID, barcode, status, Upload Date. */
create or replace function public.ka_pm_put(p_rows jsonb, p_first boolean) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (coalesce(auth.role(), '') = 'service_role' or in_scope('kl')) then raise exception 'Not your contract.'; end if;
  if jsonb_array_length(coalesce(p_rows, '[]')) > 5000 then raise exception 'At most 5000 rows at a time.'; end if;
  if p_first then insert into ka_uploads (state, kind, rows, by_id) values ('kl', 'pm', 0, current_employee_id()); end if;
  insert into ka_pm (state, schedule_id, cyr, barcode, status, uploaded_on)
  select distinct on (btrim(x.s)) 'kl', btrim(x.s), nullif(upper(btrim(x.c)), ''), nullif(btrim(x.b), ''), nullif(btrim(x.st), ''), x.u
    from jsonb_array_elements(p_rows) with ordinality as e(j, n)
    cross join lateral jsonb_to_record(e.j) as x(s text, c text, b text, st text, u date)
   where coalesce(btrim(x.s), '') <> ''
   order by btrim(x.s), e.n desc
  on conflict (state, schedule_id) do update set cyr = excluded.cyr, barcode = excluded.barcode, status = excluded.status,
    uploaded_on = excluded.uploaded_on;
  get diagnostics n = row_count;
  update ka_uploads set rows = rows + n where id = (select max(id) from ka_uploads where state = 'kl' and kind = 'pm');
  return n;
end $$;


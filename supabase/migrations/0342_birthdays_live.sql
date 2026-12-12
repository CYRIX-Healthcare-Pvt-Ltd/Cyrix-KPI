/* 0342 — Birthdays on the portal for everybody (the user, 12 Dec: "make it live now"). Test logins stay among themselves (0341). */
create or replace function public.birthdays_live() returns boolean language sql immutable as $$ select true $$;

-- 0320 · Procurement Hub (Cyrix PI) as a module SW Admin gives per person (the user, 2 Dec: "can we add procurement
-- module also?"). The portal tile was shown to E9999 by code; now it follows employee_modules like the others.
-- E9999 keeps it. The Procurement Hub keeps its own users and roles; this decides only who sees the tile.
insert into public.app_modules (code, name, description, path, icon, sort_order, is_active)
values ('purchase', 'Procurement Hub', 'Cyrix PI', '/purchase/', 'ShoppingCart', 110, true)
on conflict (code) do nothing;
insert into public.employee_modules (employee_id, module_code)
select id, 'purchase' from public.employees where upper(ecode) = 'E9999'
on conflict do nothing;

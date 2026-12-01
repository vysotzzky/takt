-- GoTrue can persist app_metadata after the initial auth.users insert.
-- Whichever Auth statement first carries the trusted marker must provision the profile.
create or replace function private.sync_employee_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare employee_name text := new.raw_app_meta_data ->> 'takt_employee_name';
begin
  if employee_name is not null then
    insert into public.profiles as p (id, display_name, role, is_active)
      values (new.id, employee_name, 'employee', coalesce(new.banned_until <= now(), true))
    on conflict (id) do update set display_name = excluded.display_name
      where p.role = 'employee' and p.display_name is distinct from excluded.display_name;
  end if;
  if tg_op = 'UPDATE' then
    if new.banned_until is distinct from old.banned_until
       or new.raw_app_meta_data ->> 'takt_access_revision' is distinct from old.raw_app_meta_data ->> 'takt_access_revision' then
      update public.profiles set is_active = coalesce(new.banned_until <= now(), true)
        where id = new.id and role = 'employee';
    end if;
  end if;
  return new;
end; $$;

insert into public.profiles(id,display_name,role,is_active)
select u.id,u.raw_app_meta_data->>'takt_employee_name','employee',coalesce(u.banned_until <= now(),true)
from auth.users u where u.raw_app_meta_data->>'takt_employee_name' is not null
on conflict(id) do nothing;

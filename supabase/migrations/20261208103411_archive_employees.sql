alter table public.profiles
  add column archived_at timestamptz,
  add constraint archived_employee_inactive
    check (archived_at is null or (role = 'employee' and not is_active));

-- Keep Auth, the roster and RLS in the same transaction. Only the server
-- can set this flag in raw_app_meta_data.
create or replace function private.sync_employee_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  employee_name text := new.raw_app_meta_data ->> 'takt_employee_name';
  removed boolean := coalesce(new.raw_app_meta_data ->> 'takt_removed' = 'true', false);
  allowed boolean := not removed and coalesce(new.banned_until <= now(), true);
begin
  if employee_name is not null then
    insert into public.profiles as p (id, display_name, role, is_active, archived_at)
      values (new.id, employee_name, 'employee', allowed, case when removed then now() end)
    on conflict (id) do update set display_name = excluded.display_name
      where p.role = 'employee' and p.display_name is distinct from excluded.display_name;
  end if;
  if tg_op = 'UPDATE' and (
      new.banned_until is distinct from old.banned_until
      or new.raw_app_meta_data ->> 'takt_removed' is distinct from old.raw_app_meta_data ->> 'takt_removed'
      or new.raw_app_meta_data ->> 'takt_access_revision' is distinct from old.raw_app_meta_data ->> 'takt_access_revision'
  ) then
    -- Shift creation holds the same profile lock.
    update public.profiles
       set is_active = allowed,
           archived_at = case when removed then coalesce(archived_at, now()) end
     where id = new.id and role = 'employee';
    if removed and (not found or exists (
      select 1 from public.shifts where employee_id = new.id and ended_at is null
    )) then
      raise exception 'cannot_archive_employee';
    end if;
  end if;
  return new;
end; $$;

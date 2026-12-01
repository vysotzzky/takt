-- Only the Auth Admin API writes raw_app_meta_data. The employee profile and
-- Auth identity change in the same transaction, including during account creation.
create function private.sync_employee_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare employee_name text := new.raw_app_meta_data ->> 'takt_employee_name';
begin
  if tg_op = 'INSERT' then
    if employee_name is not null then
      insert into public.profiles(id, display_name, role, is_active)
      values(new.id, employee_name, 'employee', coalesce(new.banned_until <= now(), true));
    end if;
  else
    if employee_name is not null and employee_name is distinct from (old.raw_app_meta_data ->> 'takt_employee_name') then
      update public.profiles set display_name = employee_name where id = new.id and role = 'employee';
    end if;
    if new.banned_until is distinct from old.banned_until then
      update public.profiles set is_active = coalesce(new.banned_until <= now(), true)
        where id = new.id and role = 'employee';
    end if;
  end if;
  return new;
end; $$;
revoke all on function private.sync_employee_profile() from public, anon, authenticated;
create trigger takt_employee_profile after insert or update of raw_app_meta_data, banned_until on auth.users
  for each row execute function private.sync_employee_profile();

-- Stable keyset pagination. Rows, joined employee names and evidence each use the caller's RLS.
create function public.shift_history(
  month_start date, employee_filter uuid default null,
  before_time timestamptz default null, before_id uuid default null, page_size integer default 50
) returns table(id uuid, employee_id uuid, employee_name text, started_at timestamptz,
                ended_at timestamptz, proofs jsonb)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.employee_id, p.display_name, s.started_at, s.ended_at,
    coalesce((select jsonb_agg(jsonb_build_object(
      'kind', e.kind, 'latitude', e.latitude, 'longitude', e.longitude,
      'accuracy_m', e.accuracy_m, 'photo_path', e.photo_path
    ) order by e.kind) from public.evidence e where e.shift_id = s.id), '[]'::jsonb)
  from public.shifts s join public.profiles p on p.id = s.employee_id
  where s.started_at >= date_trunc('month', month_start::timestamp) at time zone 'Europe/Warsaw'
    and s.started_at < (date_trunc('month', month_start::timestamp) + interval '1 month') at time zone 'Europe/Warsaw'
    and (employee_filter is null or s.employee_id = employee_filter)
    and (before_time is null and before_id is null or (s.started_at,s.id) < (before_time,before_id))
  order by s.started_at desc, s.id desc
  limit least(greatest(coalesce(page_size,50),1),250)
$$;
revoke all on function public.shift_history(date,uuid,timestamptz,uuid,integer) from public, anon;
grant execute on function public.shift_history(date,uuid,timestamptz,uuid,integer) to authenticated;

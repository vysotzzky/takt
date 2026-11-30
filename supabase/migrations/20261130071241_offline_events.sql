-- Keep the capture time and the receipt time separately for queued confirmations.
alter table public.evidence add column received_at timestamptz;
update public.evidence set received_at = recorded_at;
alter table public.evidence alter column received_at set default clock_timestamp(),
  alter column received_at set not null;
alter table public.evidence add column device_at timestamptz;

create table private.discarded_proofs (
  employee_id uuid not null references public.profiles(id),
  request_id uuid not null,
  primary key(employee_id, request_id)
);
revoke all on private.discarded_proofs from public, anon, authenticated;

create function private.proof_discarded(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from private.discarded_proofs d where d.employee_id = (select auth.uid())
    and path = d.employee_id::text || '/' || d.request_id::text || '.jpg');
$$;
revoke all on function private.proof_discarded(text) from public, anon;
grant execute on function private.proof_discarded(text) to authenticated;

create policy discarded_file_read on storage.objects for select to authenticated
  using (bucket_id='takt-evidence' and private.proof_discarded(name));
create policy discarded_file_delete on storage.objects for delete to authenticated
  using (bucket_id='takt-evidence' and private.proof_discarded(name));
create policy discarded_file_no_upload on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'takt-evidence' or not private.proof_discarded(name));

-- All writers, including the earlier app version, already hold the employee profile lock.
create function private.guard_discarded_proof() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.proof_discarded(new.photo_path) then raise exception 'event_discarded'; end if;
  return new;
end; $$;
revoke all on function private.guard_discarded_proof() from public, anon, authenticated;
create trigger guard_discarded before insert on public.evidence
  for each row execute function private.guard_discarded_proof();

create function private.discard_unlinked(event_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  perform 1 from public.profiles where id=caller and role='employee' and is_active for update;
  if not found then raise exception 'employee_required' using errcode='42501'; end if;
  if exists(select 1 from public.evidence where photo_path=caller::text || '/' || event_id::text || '.jpg') then
    return false;
  end if;
  insert into private.discarded_proofs values(caller,event_id) on conflict do nothing;
  return true;
end; $$;

create function private.record_captured_shift(event_kind text,event_id uuid,expected_shift uuid,
  start_request uuid,lat double precision,lng double precision,accuracy double precision, captured timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  target uuid := expected_shift;
  previous public.evidence%rowtype;
  effective_time timestamptz;
begin
  perform 1 from public.profiles where id=caller and role='employee' and is_active for update;
  if not found then raise exception 'employee_required' using errcode='42501'; end if;
  if start_request is not null then
    if event_kind <> 'stop' or expected_shift is not null then raise exception 'invalid_event'; end if;
    select e.shift_id into target from public.evidence e join public.shifts s on s.id=e.shift_id
      where s.employee_id=caller and e.kind='start' and e.request_id=start_request;
    if not found then raise exception 'shift_changed'; end if;
  end if;
  select e.* into previous from public.evidence e join public.shifts s on s.id=e.shift_id
    where e.request_id=event_id and s.employee_id=caller;
  if found then
    if previous.device_at is distinct from captured then raise exception 'event_conflict'; end if;
    -- Existing RPC verifies kind, owner, expected shift and location on replay.
    return private.record_shift_event(event_kind,event_id,target,lat,lng,accuracy);
  end if;
  if captured is null or not isfinite(captured) or captured > clock_timestamp()+interval '5 minutes' then
    raise exception 'invalid_clock';
  end if;
  effective_time := least(captured,clock_timestamp());
  if event_kind='start' and exists(select 1 from public.shifts where employee_id=caller and ended_at>effective_time)
    or event_kind='stop' and exists(select 1 from public.shifts where employee_id=caller and id=target and started_at>effective_time) then
    raise exception 'shift_changed';
  end if;
  target := private.record_shift_event(event_kind,event_id,target,lat,lng,accuracy);
  if event_kind='start' then update public.shifts set started_at=effective_time where id=target;
  else update public.shifts set ended_at=effective_time where id=target; end if;
  update public.evidence set device_at=captured, recorded_at=effective_time where request_id=event_id;
  return target;
end; $$;

create function public.record_captured_shift(event_kind text,event_id uuid,expected_shift uuid,
  start_request uuid,lat double precision,lng double precision,accuracy double precision,captured timestamptz)
returns uuid language sql security invoker set search_path = '' as $$
  select private.record_captured_shift(event_kind,event_id,expected_shift,start_request,lat,lng,accuracy,captured);
$$;
create function public.discard_unlinked(event_id uuid) returns boolean
language sql security invoker set search_path = '' as $$ select private.discard_unlinked(event_id); $$;
revoke all on function private.record_captured_shift(text,uuid,uuid,uuid,double precision,double precision,double precision,timestamptz),
  public.record_captured_shift(text,uuid,uuid,uuid,double precision,double precision,double precision,timestamptz),
  private.discard_unlinked(uuid), public.discard_unlinked(uuid) from public, anon, authenticated;
grant execute on function private.record_captured_shift(text,uuid,uuid,uuid,double precision,double precision,double precision,timestamptz),
  public.record_captured_shift(text,uuid,uuid,uuid,double precision,double precision,double precision,timestamptz),
  private.discard_unlinked(uuid), public.discard_unlinked(uuid) to authenticated;

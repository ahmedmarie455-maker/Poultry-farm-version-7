-- A cycle cannot start until its shed has a positive registered capacity.
-- This prevents NULL capacity from silently disabling the operational flock limit.
create or replace function public.start_production_cycle(
  p_cycle_id uuid,
  p_started_on date,
  p_actual_initial_birds integer
)
returns public.production_cycles
language plpgsql
security invoker
set search_path = pg_catalog, auth, pg_temp
as $$
declare
  v_cycle public.production_cycles;
  v_capacity integer;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_started_on is null or p_started_on > v_today then
    raise exception 'Actual stocking date cannot be in the future';
  end if;

  if p_actual_initial_birds is null or p_actual_initial_birds <= 0 then
    raise exception 'Actual initial birds must be a positive whole number';
  end if;

  select * into v_cycle
  from public.production_cycles
  where id = p_cycle_id
  for update;

  if not found then
    raise exception 'Production cycle not found';
  end if;

  if not private.has_org_role(v_cycle.organization_id, array['owner','admin','farm_manager']::text[]) then
    raise exception 'You do not have permission to start this production cycle';
  end if;

  if v_cycle.status <> 'planned' then
    raise exception 'Only planned cycles can be started';
  end if;

  if v_cycle.planned_start_date is not null and p_started_on < v_cycle.planned_start_date then
    raise exception 'Actual stocking date cannot be earlier than the planned start date';
  end if;

  select capacity_birds into v_capacity
  from public.sheds
  where id = v_cycle.shed_id
    and organization_id = v_cycle.organization_id;

  if v_capacity is null or v_capacity <= 0 then
    raise exception 'Register a positive current shed capacity before starting this cycle';
  end if;

  if p_actual_initial_birds > v_capacity then
    raise exception 'Actual initial birds exceed the current registered shed capacity. Update the shed capacity after expansion, then retry';
  end if;

  update public.production_cycles
  set status = 'active',
      started_on = p_started_on,
      actual_initial_birds = p_actual_initial_birds,
      updated_at = now()
  where id = p_cycle_id
  returning * into v_cycle;

  return v_cycle;
end;
$$;

revoke all on function public.start_production_cycle(uuid, date, integer) from public;
grant execute on function public.start_production_cycle(uuid, date, integer) to authenticated;

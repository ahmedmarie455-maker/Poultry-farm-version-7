alter table public.production_cycles
  add column if not exists planned_birds integer,
  add column if not exists actual_initial_birds integer;

update public.production_cycles
set planned_birds = initial_birds
where planned_birds is null;

alter table public.production_cycles
  alter column planned_birds set not null;

alter table public.production_cycles
  add constraint production_cycles_planned_birds_check
  check (planned_birds > 0);

alter table public.production_cycles
  add constraint production_cycles_actual_initial_birds_check
  check (actual_initial_birds is null or actual_initial_birds > 0);

alter table public.production_cycles
  add constraint production_cycles_start_data_check
  check (
    (status = 'planned' and started_on is null and actual_initial_birds is null)
    or
    (status in ('active', 'completed') and started_on is not null and actual_initial_birds is not null)
    or
    (status = 'cancelled')
  );

create or replace function public.start_production_cycle(
  p_cycle_id uuid,
  p_started_on date,
  p_actual_initial_birds integer
)
returns public.production_cycles
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_cycle public.production_cycles;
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

  if p_actual_initial_birds > v_cycle.planned_birds then
    raise exception 'Actual initial birds cannot exceed the planned flock size';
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
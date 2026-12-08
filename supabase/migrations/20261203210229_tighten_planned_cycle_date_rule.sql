alter table public.production_cycles
  drop constraint production_cycles_status_dates_check;

alter table public.production_cycles
  add constraint production_cycles_status_dates_check check (
    (status <> 'active' or started_on is not null and ended_on is null)
    and (status <> 'completed' or started_on is not null and ended_on is not null)
    and (status <> 'planned' or started_on is null and ended_on is null)
  );
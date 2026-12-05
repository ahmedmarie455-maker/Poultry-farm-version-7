begin;

create table public.production_cycles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  farm_id uuid not null,
  shed_id uuid not null,
  cycle_code text not null,
  breed text not null,
  strain text,
  status text not null default 'planned'
    check (status in ('planned','active','completed','cancelled')),
  planned_start_date date,
  started_on date,
  ended_on date,
  initial_birds integer not null check (initial_birds > 0),
  target_market_age_days integer check (target_market_age_days is null or target_market_age_days > 0),
  target_average_weight_kg numeric(8,3) check (target_average_weight_kg is null or target_average_weight_kg > 0),
  chick_supplier_id uuid,
  chick_unit_cost numeric(14,2) check (chick_unit_cost is null or chick_unit_cost >= 0),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint production_cycles_shed_org_fk
    foreign key (shed_id, farm_id, organization_id)
    references public.sheds(id, farm_id, organization_id) on delete restrict,
  constraint production_cycles_id_org_unique unique (id, organization_id),
  constraint production_cycles_code_unique unique (organization_id, cycle_code),
  constraint production_cycles_dates_check check (
    (started_on is null or planned_start_date is null or started_on >= planned_start_date)
    and (ended_on is null or started_on is not null and ended_on >= started_on)
  ),
  constraint production_cycles_status_dates_check check (
    (status <> 'active' or started_on is not null and ended_on is null)
    and (status <> 'completed' or started_on is not null and ended_on is not null)
    and (status <> 'planned' or ended_on is null)
  )
);

create table public.cycle_daily_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  cycle_id uuid not null,
  log_date date not null,
  day_number integer not null check (day_number > 0),
  mortality_birds integer not null default 0 check (mortality_birds >= 0),
  cull_birds integer not null default 0 check (cull_birds >= 0),
  feed_kg numeric(12,3) not null default 0 check (feed_kg >= 0),
  feed_cost numeric(14,2) check (feed_cost is null or feed_cost >= 0),
  average_weight_kg numeric(8,3) check (average_weight_kg is null or average_weight_kg > 0),
  water_liters numeric(12,3) check (water_liters is null or water_liters >= 0),
  temperature_min_c numeric(5,2),
  temperature_max_c numeric(5,2),
  humidity_percent numeric(5,2) check (humidity_percent is null or humidity_percent between 0 and 100),
  medicine_notes text,
  general_notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cycle_daily_logs_cycle_fk
    foreign key (cycle_id, organization_id)
    references public.production_cycles(id, organization_id) on delete restrict,
  constraint cycle_daily_logs_date_unique unique (cycle_id, log_date),
  constraint cycle_daily_logs_day_unique unique (cycle_id, day_number),
  constraint cycle_daily_logs_temperature_check check (
    temperature_min_c is null or temperature_max_c is null or temperature_min_c <= temperature_max_c
  )
);

create table public.cycle_vaccinations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  cycle_id uuid not null,
  vaccine_name text not null,
  target_age_days integer check (target_age_days is null or target_age_days > 0),
  scheduled_date date,
  administered_date date,
  dose text,
  administration_route text,
  status text not null default 'pending'
    check (status in ('pending','completed','skipped')),
  administered_by text,
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cycle_vaccinations_cycle_fk
    foreign key (cycle_id, organization_id)
    references public.production_cycles(id, organization_id) on delete restrict,
  constraint cycle_vaccinations_completion_check check (
    (status <> 'completed' or administered_date is not null)
  )
);

create table public.cycle_checklist_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  cycle_id uuid not null,
  title text not null,
  category text,
  due_date date,
  is_required boolean not null default false,
  is_completed boolean not null default false,
  completed_at timestamptz,
  completed_by uuid references auth.users(id) on delete set null,
  sort_order integer not null default 0,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cycle_checklist_items_cycle_fk
    foreign key (cycle_id, organization_id)
    references public.production_cycles(id, organization_id) on delete restrict,
  constraint cycle_checklist_completion_check check (
    (is_completed = false and completed_at is null)
    or (is_completed = true and completed_at is not null)
  )
);

create index production_cycles_org_status_idx
  on public.production_cycles (organization_id, status);
create index production_cycles_shed_idx
  on public.production_cycles (shed_id, started_on desc);
create index cycle_daily_logs_org_date_idx
  on public.cycle_daily_logs (organization_id, log_date desc);
create index cycle_vaccinations_org_schedule_idx
  on public.cycle_vaccinations (organization_id, scheduled_date);
create index cycle_checklist_items_cycle_sort_idx
  on public.cycle_checklist_items (cycle_id, sort_order);

create or replace function private.prevent_cycle_shed_change()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if new.shed_id is distinct from old.shed_id
     or new.farm_id is distinct from old.farm_id
     or new.organization_id is distinct from old.organization_id then
    raise exception 'A production cycle cannot be moved to another shed, farm, or organization';
  end if;
  return new;
end;
$$;

create trigger production_cycles_shed_immutable
before update on public.production_cycles
for each row execute function private.prevent_cycle_shed_change();

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger production_cycles_set_updated_at
before update on public.production_cycles
for each row execute function private.set_updated_at();

create trigger cycle_daily_logs_set_updated_at
before update on public.cycle_daily_logs
for each row execute function private.set_updated_at();

create trigger cycle_vaccinations_set_updated_at
before update on public.cycle_vaccinations
for each row execute function private.set_updated_at();

create trigger cycle_checklist_items_set_updated_at
before update on public.cycle_checklist_items
for each row execute function private.set_updated_at();

alter table public.production_cycles enable row level security;
alter table public.cycle_daily_logs enable row level security;
alter table public.cycle_vaccinations enable row level security;
alter table public.cycle_checklist_items enable row level security;

grant select, insert, update, delete on public.production_cycles to authenticated;
grant select, insert, update, delete on public.cycle_daily_logs to authenticated;
grant select, insert, update, delete on public.cycle_vaccinations to authenticated;
grant select, insert, update, delete on public.cycle_checklist_items to authenticated;

create policy production_cycles_select
on public.production_cycles for select to authenticated
using ((select private.has_org_role(organization_id, null)));

create policy production_cycles_insert
on public.production_cycles for insert to authenticated
with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])));

create policy production_cycles_update
on public.production_cycles for update to authenticated
using ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])))
with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])));

create policy production_cycles_delete
on public.production_cycles for delete to authenticated
using (
  status in ('planned','cancelled')
  and (select private.has_org_role(organization_id, array['owner','admin']))
);

create policy cycle_daily_logs_select
on public.cycle_daily_logs for select to authenticated
using ((select private.has_org_role(organization_id, null)));

create policy cycle_daily_logs_insert
on public.cycle_daily_logs for insert to authenticated
with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])));

create policy cycle_daily_logs_update
on public.cycle_daily_logs for update to authenticated
using ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])))
with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])));

create policy cycle_daily_logs_delete
on public.cycle_daily_logs for delete to authenticated
using ((select private.has_org_role(organization_id, array['owner','admin'])));

create policy cycle_vaccinations_select
on public.cycle_vaccinations for select to authenticated
using ((select private.has_org_role(organization_id, null)));

create policy cycle_vaccinations_insert
on public.cycle_vaccinations for insert to authenticated
with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])));

create policy cycle_vaccinations_update
on public.cycle_vaccinations for update to authenticated
using ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])))
with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])));

create policy cycle_vaccinations_delete
on public.cycle_vaccinations for delete to authenticated
using ((select private.has_org_role(organization_id, array['owner','admin'])));

create policy cycle_checklist_items_select
on public.cycle_checklist_items for select to authenticated
using ((select private.has_org_role(organization_id, null)));

create policy cycle_checklist_items_insert
on public.cycle_checklist_items for insert to authenticated
with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])));

create policy cycle_checklist_items_update
on public.cycle_checklist_items for update to authenticated
using ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])))
with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager'])));

create policy cycle_checklist_items_delete
on public.cycle_checklist_items for delete to authenticated
using ((select private.has_org_role(organization_id, array['owner','admin'])));

commit;
-- Enforce tenant-safe production-cycle references and cover existing foreign keys.
create index if not exists cycle_checklist_items_completed_by_idx
  on public.cycle_checklist_items(completed_by);
create index if not exists cycle_checklist_items_created_by_idx
  on public.cycle_checklist_items(created_by);
create index if not exists cycle_checklist_items_cycle_org_idx
  on public.cycle_checklist_items(cycle_id, organization_id);

create index if not exists cycle_daily_logs_cycle_org_idx
  on public.cycle_daily_logs(cycle_id, organization_id);
create index if not exists cycle_daily_logs_recorded_by_idx
  on public.cycle_daily_logs(recorded_by);

create index if not exists cycle_vaccinations_cycle_org_idx
  on public.cycle_vaccinations(cycle_id, organization_id);
create index if not exists cycle_vaccinations_recorded_by_idx
  on public.cycle_vaccinations(recorded_by);

create index if not exists production_cycles_created_by_idx
  on public.production_cycles(created_by);
create index if not exists production_cycles_shed_farm_org_idx
  on public.production_cycles(shed_id, farm_id, organization_id);

create index if not exists stock_movements_cycle_org_idx
  on public.stock_movements(cycle_id, organization_id);

alter table public.stock_movements
  add constraint stock_movements_cycle_org_fk
  foreign key (cycle_id, organization_id)
  references public.production_cycles(id, organization_id)
  on delete restrict;

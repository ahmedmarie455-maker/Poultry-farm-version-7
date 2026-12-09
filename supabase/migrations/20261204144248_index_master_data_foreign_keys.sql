create index if not exists partners_created_by_idx on public.partners(created_by);
create index if not exists suppliers_created_by_idx on public.suppliers(created_by);
create index if not exists customers_created_by_idx on public.customers(created_by);
create index if not exists warehouses_created_by_idx on public.warehouses(created_by);
create index if not exists inventory_items_created_by_idx on public.inventory_items(created_by);
create index if not exists stock_movements_created_by_idx on public.stock_movements(created_by);
create index if not exists stock_movements_item_org_fk_idx on public.stock_movements(item_id, organization_id);
create index if not exists stock_movements_warehouse_org_fk_idx on public.stock_movements(warehouse_id, organization_id);
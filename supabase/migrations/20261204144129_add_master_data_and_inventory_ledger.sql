-- Mar3y ERP: organization-scoped master data and stock movement ledger.
-- Existing local data is not imported or modified by this migration.
create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 160),
  phone text,
  ownership_pct numeric(7,4) check (ownership_pct is null or ownership_pct between 0 and 100),
  profit_share_pct numeric(7,4) check (profit_share_pct is null or profit_share_pct between 0 and 100),
  is_active boolean not null default true,
  notes text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text,
  name text not null check (length(trim(name)) between 2 and 160),
  phone text,
  address text,
  tax_number text,
  opening_balance numeric(20,2) not null default 0,
  is_active boolean not null default true,
  notes text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, code)
);
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text,
  name text not null check (length(trim(name)) between 2 and 160),
  phone text,
  address text,
  tax_number text,
  opening_balance numeric(20,2) not null default 0,
  is_active boolean not null default true,
  notes text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, code)
);
create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null check (length(trim(name)) between 2 and 120),
  warehouse_type text not null default 'general',
  is_active boolean not null default true,
  notes text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, code)
);
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null check (length(trim(name)) between 2 and 160),
  category text not null default 'general',
  unit text not null default 'piece',
  min_qty numeric(20,3) not null default 0 check (min_qty >= 0),
  is_active boolean not null default true,
  notes text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, code)
);
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  item_id uuid not null,
  warehouse_id uuid not null,
  movement_date date not null,
  direction text not null check (direction in ('in','out')),
  movement_type text not null,
  quantity numeric(20,3) not null check (quantity > 0),
  unit_cost numeric(20,4) not null default 0 check (unit_cost >= 0),
  total_cost numeric(20,2) generated always as (round(quantity * unit_cost, 2)) stored,
  cycle_id uuid,
  reference_type text,
  reference_id uuid,
  idempotency_key text,
  notes text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (item_id, organization_id) references public.inventory_items(id, organization_id),
  foreign key (warehouse_id, organization_id) references public.warehouses(id, organization_id),
  unique (organization_id, idempotency_key)
);
create index if not exists partners_org_name_idx on public.partners(organization_id, name);
create index if not exists suppliers_org_name_idx on public.suppliers(organization_id, name);
create index if not exists customers_org_name_idx on public.customers(organization_id, name);
create index if not exists warehouses_org_name_idx on public.warehouses(organization_id, name);
create index if not exists inventory_items_org_name_idx on public.inventory_items(organization_id, name);
create index if not exists stock_movements_org_item_date_idx on public.stock_movements(organization_id, item_id, movement_date desc);
create index if not exists stock_movements_org_warehouse_date_idx on public.stock_movements(organization_id, warehouse_id, movement_date desc);
alter table public.partners enable row level security;
alter table public.suppliers enable row level security;
alter table public.customers enable row level security;
alter table public.warehouses enable row level security;
alter table public.inventory_items enable row level security;
alter table public.stock_movements enable row level security;
grant select, insert, update on public.partners, public.suppliers, public.customers, public.warehouses, public.inventory_items, public.stock_movements to authenticated;
create policy partners_select_member on public.partners for select to authenticated using ((select private.has_org_role(organization_id, null)));
create policy partners_insert_finance on public.partners for insert to authenticated with check ((select private.has_org_role(organization_id, array['owner','admin','accountant']::text[])) and created_by = (select auth.uid()));
create policy partners_update_finance on public.partners for update to authenticated using ((select private.has_org_role(organization_id, array['owner','admin','accountant']::text[]))) with check ((select private.has_org_role(organization_id, array['owner','admin','accountant']::text[])));
create policy suppliers_select_member on public.suppliers for select to authenticated using ((select private.has_org_role(organization_id, null)));
create policy suppliers_insert_finance on public.suppliers for insert to authenticated with check ((select private.has_org_role(organization_id, array['owner','admin','accountant']::text[])) and created_by = (select auth.uid()));
create policy suppliers_update_finance on public.suppliers for update to authenticated using ((select private.has_org_role(organization_id, array['owner','admin','accountant']::text[]))) with check ((select private.has_org_role(organization_id, array['owner','admin','accountant']::text[])));
create policy customers_select_member on public.customers for select to authenticated using ((select private.has_org_role(organization_id, null)));
create policy customers_insert_finance on public.customers for insert to authenticated with check ((select private.has_org_role(organization_id, array['owner','admin','accountant']::text[])) and created_by = (select auth.uid()));
create policy customers_update_finance on public.customers for update to authenticated using ((select private.has_org_role(organization_id, array['owner','admin','accountant']::text[]))) with check ((select private.has_org_role(organization_id, array['owner','admin','accountant']::text[])));
create policy warehouses_select_member on public.warehouses for select to authenticated using ((select private.has_org_role(organization_id, null)));
create policy warehouses_insert_ops on public.warehouses for insert to authenticated with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager','storekeeper']::text[])) and created_by = (select auth.uid()));
create policy warehouses_update_ops on public.warehouses for update to authenticated using ((select private.has_org_role(organization_id, array['owner','admin','farm_manager','storekeeper']::text[]))) with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager','storekeeper']::text[])));
create policy inventory_items_select_member on public.inventory_items for select to authenticated using ((select private.has_org_role(organization_id, null)));
create policy inventory_items_insert_ops on public.inventory_items for insert to authenticated with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager','storekeeper']::text[])) and created_by = (select auth.uid()));
create policy inventory_items_update_ops on public.inventory_items for update to authenticated using ((select private.has_org_role(organization_id, array['owner','admin','farm_manager','storekeeper']::text[]))) with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager','storekeeper']::text[])));
create policy stock_movements_select_member on public.stock_movements for select to authenticated using ((select private.has_org_role(organization_id, null)));
create policy stock_movements_insert_ops on public.stock_movements for insert to authenticated with check ((select private.has_org_role(organization_id, array['owner','admin','farm_manager','storekeeper']::text[])) and created_by = (select auth.uid()));

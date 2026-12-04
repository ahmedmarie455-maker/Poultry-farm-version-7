-- Mar3y V8 | 0002 security helper isolation
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

alter function public.has_org_role(uuid, text[]) set schema private;
alter function public.seed_default_chart_of_accounts(uuid) set schema private;

-- Preserve the original argument name p_org: PostgreSQL does not allow
-- CREATE OR REPLACE to rename input arguments on an existing signature.
create or replace function private.seed_default_chart_of_accounts(p_org uuid)
returns void language plpgsql security definer
set search_path = pg_catalog, public, auth, private, pg_temp
as $$
begin
  if not private.has_org_role(p_org, array['owner','admin']) then
    raise exception 'Not authorized to initialize accounts';
  end if;

  insert into public.accounts
    (organization_id, account_code, account_name, account_type, normal_balance, is_postable, system_key)
  values
    (p_org,'1000','Assets','asset','debit',false,'assets'),
    (p_org,'2000','Liabilities','liability','credit',false,'liabilities'),
    (p_org,'3000','Equity','equity','credit',false,'equity'),
    (p_org,'4000','Revenue','revenue','credit',false,'revenue'),
    (p_org,'5000','Cost of sales','expense','debit',false,'cost_of_sales'),
    (p_org,'6000','Operating expenses','expense','debit',false,'operating_expenses'),
    (p_org,'1100','Cash and bank','asset','debit',false,'cash_bank'),
    (p_org,'1300','Inventory','asset','debit',false,'inventory'),
    (p_org,'1500','Fixed assets','asset','debit',false,'fixed_assets'),
    (p_org,'2100','Trade payables','liability','credit',false,'trade_payables')
  on conflict (organization_id, account_code) do nothing;

  update public.accounts a set parent_account_id = p.id
  from public.accounts p
  where a.organization_id = p_org and p.organization_id = p_org
    and ((a.account_code = '1100' and p.account_code = '1000')
      or (a.account_code = '1300' and p.account_code = '1000')
      or (a.account_code = '1500' and p.account_code = '1000')
      or (a.account_code = '2100' and p.account_code = '2000'));

  insert into public.accounts
    (organization_id, account_code, account_name, account_type, normal_balance, parent_account_id, is_postable, system_key)
  select p_org, v.code, v.name, v.type, v.normal, p.id, true, v.system_key
  from (values
    ('1110','Main cash','asset','debit','cash_main'),
    ('1120','Bank accounts','asset','debit','bank_accounts'),
    ('1200','Accounts receivable','asset','debit','accounts_receivable'),
    ('1310','Feed inventory','asset','debit','feed_inventory'),
    ('1320','Medicine and vaccines inventory','asset','debit','medicine_inventory'),
    ('1330','Other farm supplies inventory','asset','debit','supplies_inventory'),
    ('1400','Growing flock / production work in progress','asset','debit','growing_flock_wip'),
    ('1510','Farm buildings and equipment','asset','debit','farm_fixed_assets'),
    ('1590','Accumulated depreciation','asset','credit','accumulated_depreciation'),
    ('2110','Supplier payables','liability','credit','supplier_payables'),
    ('2200','Partner loans payable','liability','credit','partner_loans_payable'),
    ('2300','Accrued expenses','liability','credit','accrued_expenses'),
    ('3100','Partner capital','equity','credit','partner_capital'),
    ('3200','Retained earnings','equity','credit','retained_earnings'),
    ('3300','Partner current accounts','equity','credit','partner_current_accounts'),
    ('4100','Live poultry sales','revenue','credit','live_poultry_sales'),
    ('4200','Manure and by-product sales','revenue','credit','byproduct_sales'),
    ('4900','Other revenue','revenue','credit','other_revenue'),
    ('5100','Cost of birds sold','expense','debit','cost_of_birds_sold'),
    ('6100','Salaries and wages','expense','debit','salaries_wages'),
    ('6200','Electricity and fuel','expense','debit','electricity_fuel'),
    ('6300','Veterinary and treatment expenses','expense','debit','veterinary_expenses'),
    ('6400','Rent expense','expense','debit','rent_expense'),
    ('6500','Transportation and loading','expense','debit','transport_expense'),
    ('6600','Repairs and maintenance','expense','debit','repairs_maintenance'),
    ('6700','Depreciation expense','expense','debit','depreciation_expense'),
    ('6800','Administration and other expenses','expense','debit','administration_expenses')
  ) as v(code,name,type,normal,system_key)
  join public.accounts p on p.organization_id = p_org and p.account_code = case
    when v.code in ('1110','1120') then '1100'
    when v.code in ('1200','1400') then '1000'
    when v.code in ('1310','1320','1330') then '1300'
    when v.code in ('1510','1590') then '1500'
    when v.code = '2110' then '2100'
    when v.code in ('2200','2300') then '2000'
    when v.code in ('3100','3200','3300') then '3000'
    when v.code in ('4100','4200','4900') then '4000'
    when v.code = '5100' then '5000'
    else '6000'
  end
  on conflict (organization_id, account_code) do nothing;
end;
$$;

revoke all on function private.has_org_role(uuid, text[]) from public, anon;
grant execute on function private.has_org_role(uuid, text[]) to authenticated;
revoke all on function private.seed_default_chart_of_accounts(uuid) from public, anon, authenticated;

-- These compatibility wrappers are invoker-only and have no client EXECUTE grant.
-- Existing SECURITY DEFINER business RPCs call them as their owner.
create or replace function public.has_org_role(p_org uuid, p_roles text[] default null)
returns boolean language sql stable security invoker
set search_path = pg_catalog, private
as $$ select private.has_org_role(p_org, p_roles); $$;
revoke all on function public.has_org_role(uuid, text[]) from public, anon, authenticated;

create or replace function public.seed_default_chart_of_accounts(p_org uuid)
returns void language sql security invoker
set search_path = pg_catalog, private
as $$ select private.seed_default_chart_of_accounts(p_org); $$;
revoke all on function public.seed_default_chart_of_accounts(uuid) from public, anon, authenticated;

comment on schema private is 'Internal Mar3y helper functions; not exposed through the Supabase Data API.';

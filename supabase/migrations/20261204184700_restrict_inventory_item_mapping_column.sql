-- Keep inventory_account_key finance-controlled.
-- Storekeepers and farm managers may maintain item master data, but must not
-- assign or change the General Ledger inventory account through PostgREST.
REVOKE INSERT, UPDATE ON TABLE public.inventory_items FROM authenticated;

GRANT INSERT (
  organization_id,
  code,
  name,
  category,
  unit,
  min_qty,
  is_active,
  notes
) ON TABLE public.inventory_items TO authenticated;

GRANT UPDATE (
  code,
  name,
  category,
  unit,
  min_qty,
  is_active,
  notes,
  updated_at
) ON TABLE public.inventory_items TO authenticated;

-- The finance-only SECURITY DEFINER RPC remains the sole supported path
-- for setting inventory_account_key and performs its own organization/role checks.

-- Shed capacity editing must not grant authenticated operators the ability
-- to rewrite shed identity, ownership, farm association, or lifecycle metadata.
revoke update on table public.sheds from authenticated;
revoke update (id, organization_id, farm_id, code, name, is_active, created_at)
  on table public.sheds from authenticated;
grant update (capacity_birds) on table public.sheds to authenticated;

-- RLS policy sheds_update_manager remains the organization/role boundary.

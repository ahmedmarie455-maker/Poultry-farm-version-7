CREATE OR REPLACE FUNCTION public.set_inventory_item_account_mapping(
  p_organization_id uuid,
  p_item_id uuid,
  p_inventory_account_key text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, auth, pg_temp
AS $$
DECLARE
  v_account_id uuid;
  v_rows integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT private.has_org_role(p_organization_id, ARRAY['owner','admin','accountant']) THEN
    RAISE EXCEPTION 'Not authorized to configure inventory account mappings';
  END IF;
  IF p_inventory_account_key NOT IN ('feed_inventory','medicine_inventory','supplies_inventory') THEN
    RAISE EXCEPTION 'Unsupported inventory account mapping';
  END IF;

  SELECT a.id INTO v_account_id
  FROM public.accounts a
  WHERE a.organization_id = p_organization_id
    AND a.system_key = p_inventory_account_key
    AND a.is_active AND a.is_postable;
  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'The selected inventory account is missing or not postable';
  END IF;

  UPDATE public.inventory_items
  SET inventory_account_key = p_inventory_account_key
  WHERE id = p_item_id
    AND organization_id = p_organization_id
    AND is_active;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'Inventory item is missing, inactive, or belongs to another organization';
  END IF;

  INSERT INTO public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,details)
  VALUES (
    p_organization_id, auth.uid(), 'inventory_item.account_mapped',
    'inventory_item', p_item_id,
    jsonb_build_object('inventory_account_key', p_inventory_account_key, 'account_id', v_account_id)
  );

  RETURN p_inventory_account_key;
END;
$$;

REVOKE ALL ON FUNCTION public.set_inventory_item_account_mapping(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_inventory_item_account_mapping(uuid, uuid, text) TO authenticated;

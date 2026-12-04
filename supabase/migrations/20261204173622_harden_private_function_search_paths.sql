-- Harden private helper functions as well; all referenced objects are schema-qualified.
ALTER FUNCTION private.has_org_role(uuid, text[])
  SET search_path = pg_catalog, auth, pg_temp;
ALTER FUNCTION private.seed_default_chart_of_accounts(uuid)
  SET search_path = pg_catalog, auth, pg_temp;
ALTER FUNCTION private.prevent_cycle_shed_change()
  SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION private.set_updated_at()
  SET search_path = pg_catalog, pg_temp;

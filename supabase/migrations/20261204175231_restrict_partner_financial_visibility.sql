-- Partner ownership and profit-share data is financial information.
-- Restrict direct reads to roles that already manage partner records.
DROP POLICY IF EXISTS partners_select_member ON public.partners;
CREATE POLICY partners_select_finance
  ON public.partners
  FOR SELECT
  TO authenticated
  USING ((SELECT private.has_org_role(organization_id, ARRAY['owner','admin','accountant']::text[])));

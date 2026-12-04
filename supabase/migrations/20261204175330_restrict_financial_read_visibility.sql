-- Chart of accounts, accounting periods and journal contents are finance-only data.
DROP POLICY IF EXISTS accounts_select_member ON public.accounts;
CREATE POLICY accounts_select_finance
  ON public.accounts FOR SELECT TO authenticated
  USING ((SELECT private.has_org_role(organization_id, ARRAY['owner','admin','accountant']::text[])));

DROP POLICY IF EXISTS periods_select_member ON public.accounting_periods;
CREATE POLICY periods_select_finance
  ON public.accounting_periods FOR SELECT TO authenticated
  USING ((SELECT private.has_org_role(organization_id, ARRAY['owner','admin','accountant']::text[])));

DROP POLICY IF EXISTS journals_select_member ON public.journal_entries;
CREATE POLICY journals_select_finance
  ON public.journal_entries FOR SELECT TO authenticated
  USING ((SELECT private.has_org_role(organization_id, ARRAY['owner','admin','accountant']::text[])));

DROP POLICY IF EXISTS lines_select_member ON public.journal_lines;
CREATE POLICY lines_select_finance
  ON public.journal_lines FOR SELECT TO authenticated
  USING ((SELECT private.has_org_role(organization_id, ARRAY['owner','admin','accountant']::text[])));

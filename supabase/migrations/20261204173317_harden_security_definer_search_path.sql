-- Harden SECURITY DEFINER functions against object shadowing.
-- All application objects referenced by these functions are schema-qualified.
ALTER FUNCTION public.create_organization(text, text)
  SET search_path = pg_catalog, auth, pg_temp;
ALTER FUNCTION public.post_journal_entry(uuid)
  SET search_path = pg_catalog, auth, pg_temp;
ALTER FUNCTION public.reverse_journal_entry(uuid, date, text)
  SET search_path = pg_catalog, auth, pg_temp;

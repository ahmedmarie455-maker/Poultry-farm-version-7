-- Remove exposed schemas from the search path of trigger and operational functions.
-- Every application table/helper referenced by these functions is schema-qualified.
ALTER FUNCTION public.guard_journal_entry_mutation()
  SET search_path = pg_catalog, auth, pg_temp;
ALTER FUNCTION public.guard_journal_line_mutation()
  SET search_path = pg_catalog, auth, pg_temp;
ALTER FUNCTION public.start_production_cycle(uuid, date, integer)
  SET search_path = pg_catalog, auth, pg_temp;

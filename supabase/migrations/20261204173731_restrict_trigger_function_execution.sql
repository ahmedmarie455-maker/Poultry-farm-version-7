-- Trigger functions are invoked by their owning triggers, not by application clients.
REVOKE EXECUTE ON FUNCTION public.guard_journal_entry_mutation() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_journal_line_mutation() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION private.prevent_cycle_shed_change() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION private.set_updated_at() FROM PUBLIC, anon, authenticated;

-- Starting a cycle is an authenticated operational action, never an anonymous RPC.
REVOKE EXECUTE ON FUNCTION public.start_production_cycle(uuid, date, integer) FROM PUBLIC, anon;

-- These two SECURITY DEFINER routines are internal implementation details.
-- The browser app has no direct RPC calls for either routine.
-- The purchase and reversal routines may still invoke journal posting as their owner.
REVOKE EXECUTE ON FUNCTION public.post_journal_entry(uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.reverse_journal_entry(uuid, date, text) FROM authenticated;

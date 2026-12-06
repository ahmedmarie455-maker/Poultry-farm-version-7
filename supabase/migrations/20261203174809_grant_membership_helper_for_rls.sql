-- Mar3y V8 | 0004 grant invoker membership helper for RLS
-- This function is SECURITY INVOKER and only exposes the caller's own membership
-- predicate. RLS depends on being able to execute it as authenticated.
grant execute on function public.has_org_role(uuid, text[]) to authenticated;

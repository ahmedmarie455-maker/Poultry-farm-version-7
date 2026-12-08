-- PostgreSQL grants EXECUTE on new functions to PUBLIC by default.
-- Remove that global default so future SECURITY DEFINER functions are not exposed
-- unless a migration explicitly grants execution to the intended role.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Supabase Staging also had schema-specific default grants for anon/authenticated.
-- Remove those grants for future functions created in the public schema.
-- Existing function ACLs are intentionally unchanged.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

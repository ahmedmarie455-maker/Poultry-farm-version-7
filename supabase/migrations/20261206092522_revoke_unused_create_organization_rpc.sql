-- Organization creation is provisioned through a trusted workflow, not a browser-callable RPC.
-- Keep this SECURITY DEFINER routine outside the authenticated public API surface.
REVOKE EXECUTE ON FUNCTION public.create_organization(text, text) FROM PUBLIC, anon, authenticated;

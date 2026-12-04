# Staging browser smoke test

## Purpose

Test the Supabase Auth and organization-scoped read path without changing the production backend or the installed production PWA.

## Explicit backend selection

- The normal app URL defaults to the existing Production Supabase project.
- Append `?backend=staging` to the app URL to explicitly select the separate `Mar3y ERP Staging` project (`kdzuqqxrykbugpovvbgj`).
- A persistent amber **STAGING TEST ENVIRONMENT** banner is displayed while staging mode is active.
- The staging publishable key is public-client configuration only. Never put a Supabase secret or service-role key in browser code.
- Do not install this temporary preview as a PWA. The manifest start URL intentionally remains the normal app path and does not preserve the query-string backend selector.

## Test user and organization

- Test account: `ahmedmarie455@gmail.com`
- The account was confirmed and a successful sign-in was recorded in Supabase Auth.
- Organization: `Mar3y Poultry Farm`
- Membership: active `owner`
- Base currency/time zone: EGP / Africa-Cairo
- Chart of accounts: 37 rows (27 postable)
- Current accounting period: one open period
- Staging contains no imported legacy business data.

## Manual browser smoke test

1. Open the feature-branch preview with `?backend=staging` appended.
2. Confirm the amber **STAGING TEST ENVIRONMENT** banner is visible before login.
3. Sign in with the staging test account and its staging password.
4. Confirm the app opens and the signed-in account is mapped to the active `owner` membership.
5. Confirm the cloud workspace loader reads the organization's accounts and open accounting period.
6. Confirm no Production organization, data, or writes are involved.

## Safety boundaries

- No production deployment, Pages source change, PR merge, or production database change is authorized by this test.
- Cloud workspace reads remain read-only in the browser data layer; `writesEnabled` remains false.
- This smoke test does not prove journal posting, financial transactions, or full RLS isolation between two real user accounts. Those require dedicated automated/integration tests.

## Database grant hardening

The eleventh migration, `20261204171240_harden_public_table_grants.sql`, was applied to Staging and verified.

- `anon` has no table or sequence privileges on the application's public schema.
- `authenticated` retains CRUD table privileges, but no longer has `TRUNCATE`, `REFERENCES`, or `TRIGGER` table privileges.
- PostgreSQL default privileges for future public tables/sequences created by the migration role `postgres` were tightened for the same boundary.
- RLS remains enabled on all 19 public application tables; policies are scoped to authenticated organization members and roles.
- The migration did not alter Production.

The default privileges owned by the separate platform role `supabase_admin` were not changed because the migration role cannot alter another role's defaults. The repository's hosted migrations run as `postgres`, and those defaults are now hardened for subsequent migration-created objects.

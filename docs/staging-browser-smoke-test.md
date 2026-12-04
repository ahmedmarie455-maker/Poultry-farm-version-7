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

The public table-grant hardening migration, `20261204171240_harden_public_table_grants.sql`, and four subsequent database-function hardening migrations were applied to Staging and verified. Staging now has all seventeen migration-history entries tracked in the repository.

- `anon` has no table or sequence privileges on the application's public schema.
- `authenticated` retains CRUD table privileges, but no longer has `TRUNCATE`, `REFERENCES`, or `TRIGGER` table privileges.
- PostgreSQL default privileges for future public tables/sequences created by the migration role `postgres` were tightened for the same boundary.
- RLS remains enabled on all 19 public application tables; policies are scoped to authenticated organization members and roles.
- All ten application functions in the `public` and `private` schemas that have an explicit `search_path` now omit `public` from that path.
- Trigger-only functions no longer grant `EXECUTE` to `PUBLIC`, `anon`, or `authenticated`. The production-cycle start RPC remains available to authenticated users but is no longer callable by `anon`.
- Partner ownership and profit-share records are now readable only by `owner`, `admin`, and `accountant`; storekeepers, farm managers, and viewers cannot query these records directly through the Data API.
- Three exposed `SECURITY DEFINER` RPCs remain callable by authenticated users by design: organization creation, journal posting, and journal reversal. Their bodies check `auth.uid()` and organization roles where applicable. Supabase's advisor still reports these as warnings because they are privileged API endpoints; keep them under review.
- The migration did not alter Production.

The default privileges owned by the separate platform role `supabase_admin` were not changed because the migration role cannot alter another role's defaults. The repository's hosted migrations run as `postgres`, and those defaults are now hardened for subsequent migration-created objects.

## Password recovery regression and remaining manual verification

The recovery redirect now preserves the current query string, including `?backend=staging`, so a Staging recovery flow does not silently return to Production. The recovery UI also explains Supabase email rate limiting and prevents duplicate clicks while a request is in flight. Automated regression tests cover both behaviors, and the latest static validation workflow passed.

The live email flow has not yet passed a final browser test. Supabase previously returned `429 email rate limit exceeded` after repeated reset requests, so do not repeatedly request emails. After the rate-limit window has cleared, test once using the Staging preview and verify that the recovery email lands back on the same Staging URL. The previous redirect to `localhost:3000` also means the Staging Auth URL configuration and recovery email template should be checked: the allowed redirect URL must match the preview URL, and a custom recovery template should use `{{ .RedirectTo }}` (or the confirmation URL carrying the redirect) rather than hard-coding `{{ .SiteURL }}`.

No Auth URL configuration, email template, leaked-password protection setting, or Production Auth setting was changed by this work because those project-level settings are not available through the connected Supabase actions used here.


## Partner financial visibility

Migration `20261204175231_restrict_partner_financial_visibility.sql` narrows the partners table SELECT policy from any active organization member to `owner`, `admin`, and `accountant`. This protects partner ownership percentages and profit-share details from operational roles that do not need them. The policy was applied and queried in Staging. Insert/update policies remain limited to the same finance roles.

## Finance-only read access

Migration `20261204175330_restrict_financial_read_visibility.sql` restricts SELECT access on `accounts`, `accounting_periods`, `journal_entries`, and `journal_lines` to `owner`, `admin`, and `accountant`. Before this change, any active organization member could query these financial tables directly through the Data API even though the UI hid finance screens from operational roles. The four updated policies were applied and verified in Staging; write policies were not broadened.

## Journal posting retry safety

Migration `20261204180145_make_journal_posting_idempotent.sql` makes `post_journal_entry(uuid)` safe to retry after a successful commit when the browser did not receive the original response. It locks the journal row, verifies the caller is an authorized finance role, and returns the existing journal ID when that journal is already posted. It does not create a second posting or duplicate audit event. Draft posting still performs the existing balance, period, currency, and account validations. This was applied and verified in Staging; automated regression coverage checks the authorization-before-idempotency order and the row lock.


### Rollback-only SQL verification of posting retry

A Staging SQL test ran as the authenticated owner using a temporary balanced EGP journal dated within the open accounting period. The first RPC call posted it, the second call returned the same journal ID, and the audit query showed exactly one `journal.posted` event. The test was enclosed in an explicit transaction and rolled back; a follow-up query confirmed zero rows remain for the test journal ID. This validates the actual database behavior without retaining test financial records.

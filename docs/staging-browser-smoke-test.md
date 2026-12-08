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

1. Open the release-candidate preview with `?backend=staging` appended.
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

The public table-grant hardening migration, `20261204171240_harden_public_table_grants.sql`, and four subsequent database-function hardening migrations were applied to Staging and verified. Staging now has all twenty-two migration-history entries tracked in the repository.

- `anon` has no table or sequence privileges on the application's public schema.
- `authenticated` retains CRUD table privileges, but no longer has `TRUNCATE`, `REFERENCES`, or `TRIGGER` table privileges.
- PostgreSQL default privileges for future public tables/sequences created by the migration role `postgres` were tightened for the same boundary.
- RLS is enabled on all 21 public application tables, including the two new purchase tables; policies are scoped to authenticated organization members and roles.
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


## Atomic purchase invoice — Staging-only first transaction slice

Migrations `20261204180834_create_atomic_purchase_invoice.sql`, `20261204181433_index_purchase_invoice_foreign_keys.sql`, and `20261204181618_add_inventory_account_mapping_rpc.sql` are applied and tracked. Staging now has 21 migrations.

- `create_purchase_invoice(jsonb)` is the first atomic document RPC. It validates finance-role membership, supplier/cycle/partner/item/warehouse organization scope, date/open period, and active postable inventory accounts. It inserts the purchase header and lines, stock receipt movements, balanced journal, and audit events in one transaction.
- It supports supplier credit and direct partner funding only. Partner-paid amount credits partner capital (3100); the unpaid remainder credits supplier payables (2110). It does not record company cash/bank activity. Company-funded cash/bank settlements are intentionally unsupported until cloud treasury account mapping and payment allocation are implemented.
- The same idempotency key with the same payload returns the original invoice and journal. Reusing a key with a different payload is rejected.
- Purchase invoice tables grant authenticated users SELECT only; direct INSERT/UPDATE/DELETE table privileges are revoked. Finance-only RLS limits document reads. The only current write route is the SECURITY DEFINER RPC, which checks `auth.uid()` and owner/admin/accountant membership.
- Inventory items require a finance-approved account mapping before a cloud purchase can post. `set_inventory_item_account_mapping(uuid,uuid,text)` permits only owner/admin/accountant, supports only feed/medicine/supplies inventory accounts, validates the target account is active/postable, and records an audit event. Storekeepers cannot change this mapping.
- All nine new purchase foreign-key relationships have supporting indexes; the performance advisor no longer reports unindexed foreign keys after this addition.
- A rollback-only SQL integration test created a two-line invoice worth EGP 320, with EGP 100 partner capital and EGP 220 supplier payable. It created two stock movements, four journal lines, balanced debits/credits at EGP 320, and one purchase audit event. A retry returned the same invoice/journal, without duplicate documents or stock movements. The explicit transaction was rolled back; follow-up checks confirmed no supplier, warehouse, item, partner, purchase, journal, mapping, or audit fixtures remained.
- A separate rollback-only role test confirmed a finance-role mapping succeeds and is audited once, while the same user's temporary storekeeper role is denied from changing it. The test restored the membership and rolled back.

**Important UI boundary:** the Supabase transaction client is now loaded by the app shell and covered by unit tests, but the existing legacy Purchases screen still uses its local transaction engine. The purchase RPC is not yet wired into that screen. Do not enter production purchases expecting this staging RPC to update the visible local app, and do not treat the current screen as cloud-synced.

Current checks: 21 public tables with RLS, zero anon table grants, zero application functions with an explicit `search_path` containing `public`; `anon` cannot execute either purchase RPC and cannot insert purchase tables. Security Advisor still reports five authenticated-callable SECURITY DEFINER endpoints (organization creation, journal post/reversal, purchase invoice creation, and inventory account mapping) plus the existing leaked-password protection warning. These are visible warnings, not waived controls; their bodies and role checks remain subject to review.


## Partner contribution precision guard

Migration `20261204182233_guard_purchase_partner_amount_precision.sql` adds a server-side trigger on purchase invoice headers. It checks the original request payload before accepting the rounded numeric column value, rejecting partner-funded amounts with more than two decimal places or a payload/value mismatch. This closes a direct-RPC input gap that a browser-only decimal validator could not enforce. A rollback-only Staging test submitted EGP 100.123; the RPC rejected it and no invoice or journal remained. The trigger function has no EXECUTE grant for anon or authenticated users; it only runs as a table trigger.


## Staging-only application service gate

The app-level `AuthService` now exposes `createCloudPurchaseInvoice`, `setCloudInventoryAccountMapping`, and `listCloudPurchaseInvoices`. The write wrappers hard-stop unless `?backend=staging` is explicitly selected, derive the organization ID from the active membership (rather than trusting a form-supplied organization), and require owner/admin/accountant membership. The shared transaction client remains loaded in the app shell and the service worker cache was bumped to v18. This is still a service/API integration only: the legacy Purchases screen has not been connected to these methods.


## Automated Chromium browser smoke test

The repository includes a Playwright browser smoke test and a GitHub Actions workflow:

- `playwright.config.cjs` starts a temporary local static server for the checked-out branch.
- `tests/staging-browser-smoke.spec.cjs` verifies the Staging banner, Staging page title, visible login form, Supabase SDK initialization, and absence of browser JavaScript exceptions.
- The authenticated test signs into the **Staging** project, checks the active workspace, opens Purchases, and loads the cloud workspace. It asserts all Supabase traffic uses the Staging project and that the browser performs no REST table writes during this read-only journey.
- The authenticated test deliberately creates no supplier, partner, warehouse, item, invoice, stock movement, or journal record.

To enable the authenticated test, add these repository Actions secrets:

- `STAGING_E2E_EMAIL`: email of the dedicated Staging test owner account.
- `STAGING_E2E_PASSWORD`: that Staging account's password.

Never use Production credentials, and never put a password in source code, a workflow input, a commit, or a chat message. Without both secrets, the unauthenticated browser-shell test still runs and the authenticated test is explicitly skipped.

Run **Actions → ERP static validation → Run workflow** to execute the test manually after setting the secrets. It also runs for pull requests targeting `test/staging-browser-smoke`.

This browser check validates login and read-only cloud loading only. A real invoice-entry test still requires the company's true supplier, partner, warehouse, inventory-item and finance-approved account-mapping data to be entered into Staging first. No sample company data is seeded automatically.


## Current release candidate status — 2026-12-06

This section supersedes the historical migration counts, RPC exposure counts, and purchases-UI descriptions in the earlier notes above.

### Migration and database state

- Supabase Staging has **25 applied migration records**. The release branch now tracks all 25 migration files, including `20261206092522_revoke_unused_create_organization_rpc.sql`, which was already applied in Staging and has been added to GitHub to restore source/history parity. Do not reapply it to Staging.
- Supabase Production remains at its original **9 migrations**. No Production schema, Auth setting, user, or business data was changed.
- The latest Staging catalog check shows that `public.create_purchase_invoice(jsonb)` and `public.set_inventory_item_account_mapping(uuid, uuid, text)` remain callable by `authenticated` intentionally. Both are SECURITY DEFINER entry points whose bodies check `auth.uid()` and the caller's owner/admin/accountant organization role. Anonymous and PUBLIC execution are denied.
- Direct browser execution of `public.create_organization(text, text)`, `public.post_journal_entry(uuid)`, and `public.reverse_journal_entry(uuid, date, text)` is revoked. Internal helper SECURITY DEFINER routines are in the private schema and are not exposed as public RPC endpoints.
- The current Staging Security Advisor still reports the two intentionally callable purchase/mapping endpoints and **Leaked Password Protection Disabled**. The latter is a release gate that requires a manual review and enablement in Supabase Authentication → Password Security, after confirming the project's plan and impact.

### Current application and browser coverage

- The Release Candidate includes the Supabase-authenticated Cloud Purchases workspace. The current Playwright authenticated Staging test signs in, opens Purchases, loads the cloud workspace, and checks that it uses the Staging project without REST writes. This passed on the earlier Release Candidate head in Actions runs #378 and #379 (2/2 Chromium tests in each run).
- This browser journey is read-only. It does **not** create a real purchase invoice. The Staging organization still needs the company's actual suppliers, partners, warehouses, inventory items, and finance-approved inventory mappings before invoice entry can be accepted end to end.
- The live password-reset email and recovery-link journey has not yet been re-verified in a browser. Automated recovery regression tests exist; the earlier Staging attempt hit Supabase email rate limiting. Verify the Auth redirect allow-list and recovery template, then test once on the Staging URL while preserving `?backend=staging`.
- The supplied Mar3y logo is integrated into the login/sidebar and the PWA icon assets (192×192, 512×512, Apple touch 180×180, favicon 32×32, and SVG). The manifest and app shell reference these assets. The Service Worker is now `mar3y-erp-v25`. Actual installed Android/iOS launcher-icon refresh still needs device-level acceptance after a release is deployed.

### Google Drive backup acceptance

- The Release Candidate now accepts the existing deployed Apps Script `ping` response contract: `{ ok, hasBackup, latestRevision }`. The existing Web App URL and token remain unchanged.
- No Apps Script source edit, new deployment, URL change, or token rotation is required for this integration. The local-first queue/retry, recovery snapshot, redaction, restore settings preservation, stale-revision handling, and 30-version retention behavior remain covered by tests for the existing script.
- The live Google Drive end-to-end flow still needs acceptance from the running ERP using the already configured deployment: run Test connection, upload a small test snapshot, restore it in a second browser/device, and verify the stale-version conflict. Do not change the existing Apps Script deployment or credentials.

### Cycle profit allocation and accounting boundary

- Cycle close uses a review screen and calculates management compensation separately (default 25%, owner/admin configurable) from the residual partner pool allocated by positive, unrepaid capital balances. Partner loans are excluded; company-refundable deposits funded by a partner are included once as capital.
- Closing is blocked when general expenses during the cycle period remain unallocated. The current net-profit basis is still an operational cycle calculation using cycle revenue and assigned direct costs; it is not yet a complete statutory profit figure or final overhead/COGS policy.
- The saved allocation is a pending calculation snapshot only. It does not create a payable, GL posting, or payment. A separate distribution approval/correction/reversal/payment workflow is not implemented. Loss allocation remains separate and must follow the signed partner agreement. Do not use the snapshot as authority to pay partners.

### Release safety

- PR #5 remains Draft. `main`, GitHub Pages, and Supabase Production have not been updated. All original feature branches remain intact.
- The CI results #378 and #379 refer to the earlier head `f80ef75`; the latest security migration, Drive verification, and service-worker changes require their own fresh CI run before considering the updated candidate validated.


### Verification update — after CI run #397

The Release Candidate's newer security, Drive-health and PWA-cache changes were revalidated on commit `901f14c282402b2dce8c27330387570febcf56ec`: GitHub Actions run #397 passed the 25-migration completeness check, all 47 Node tests (0 failures / 0 skipped), and both Chromium Staging browser tests (2/2). This supersedes the earlier note above saying those changes were awaiting a fresh CI run. The live Drive, live password-reset email, and company-data invoice-entry gates remain external acceptance items.


### User-confirmed Drive integration decision

The user confirmed that the existing Google Apps Script deployment is already working and should remain in use. Do not request a code edit, a new Web App deployment, a URL change, or token rotation. The Release Candidate's Test connection has been restored to the existing authenticated ping response shape `{ ok, hasBackup, latestRevision }`, and the source/test files are aligned to the existing script contract.


### Current Release Candidate verification — 2026-12-06

This section supersedes the earlier historical workflow/head counts and the earlier description that the purchase RPC was not connected to a UI.

- Current Release Candidate head: `c26068a0c1702034ce673bc023372418949e827a`.
- GitHub Actions PR run **#411** passed on this exact commit: all **25** Staging migration files are tracked; **47/47** Node tests passed with 0 failures and 0 skipped; Chromium Staging browser tests passed **2/2**.
- With `?backend=staging`, the Purchases route renders the separate Cloud Purchases workspace. Its invoice form uses the Supabase transaction service and atomic purchase RPC. Production remains the default and uses the existing local purchase ledger; Staging cloud documents are not merged into that local ledger.
- The automated authenticated browser test verifies Staging login, Purchases navigation and read-only cloud workspace loading. It intentionally performs no financial writes. A real browser-created invoice test is still pending and requires company-approved Staging suppliers, partners, warehouses, inventory items and finance-approved inventory-account mappings. The separate rollback-only SQL integration test verified atomic posting, balanced journal lines, stock movements and same-key idempotency without retaining fixture records.
- The existing Apps Script deployment, Web App URL and token remain unchanged. The ERP accepts its current `{ ok, hasBackup, latestRevision }` ping response. Live connectivity, backup upload, second-device restore and stale-version conflict checks still need to be accepted using that existing deployment; do not edit or redeploy Apps Script.
- Live password recovery, the Auth redirect allow-list/template review, and the manual leaked-password protection setting remain open. Staging Security Advisor still reports Leaked Password Protection Disabled.
- Staging has 25 applied migrations; Production remains at 9. No Production schema/data/Auth change, Pages change, merge to `main` or deployment occurred.
- Cycle close writes a locked allocation snapshot with `approvalStatus: pending` and `postingStatus: not_posted`. The snapshot is only an operational calculation; it does not authorize payment or create a payable/journal. The underlying cycle-profit basis and overhead/COGS/mortality/loss policies need accounting sign-off.
- The supplied Mar3y logo and PWA assets are integrated in the repository. Actual installed Android/iOS icon refresh still requires device acceptance after deployment.

## Latest verification update — 6 December 2026

- Release Candidate head under test: `0a101af654afb5487537cab6f6041207dfa67267`.
- Push run **#442** and pull-request run **#443** both passed on that exact application/test head.
- All **25** Staging migration files were present; **47/47** Node unit/regression tests passed (0 failures, 0 skipped); Chromium browser smoke passed **2/2**.
- The authenticated browser journey signed into Staging and loaded the Cloud Purchases workspace without creating or changing any cloud records. It asserted that all Supabase traffic remained on the Staging project and that no REST write request was sent.
- Before completing that browser journey, the app's internal finance QA suite returned and checked **11** relevant passing scenarios. A new linked-OPEX case now verifies that an operating expense tied to a cycle is included in the cycle's direct costs, lowers cycle net profit, and is included in the close snapshot.
- Other tested cycle rules include optional cycle links for company-level/pre-opening transactions, exclusion of CAPEX from cycle OPEX, blocking close while operating overhead remains unallocated, and preserving pending (not approved/posted/paid) allocation status.
- PR #5 remains Draft. The workflow did not post a purchase invoice, modify company master data, send a password-reset email, run the live Drive backup/restore flow, or access Production.
- No migration was applied to either database as part of these test runs. Production remains outside this Staging browser test.

The automated results are not substitutes for the remaining external acceptance checks: live Drive upload and restore on a second device; one live Staging password-recovery flow; company-data purchase acceptance; manual leaked-password protection review; accounting-policy approval; and a separately reviewed Production/Pages cutover.

## Documentation-only follow-up — 6 December 2026

After application/test head `0a101af654afb5487537cab6f6041207dfa67267` passed runs #442 and #443, three documentation-only commits advanced the branch to `72413b8d78ede6f2f4d799f8ee45fdd0a1783240`. GitHub Actions **#448 (push)** and **#449 (pull request)** both passed on this latest branch head. The same workflow checks passed again: 25 migration files tracked, 47/47 Node tests passed with no failures/skips, and 2/2 Chromium Staging browser tests passed. No application code, migrations, or backend data/settings changed in the documentation-only follow-up.

## Staging security-default verification — 6 December 2026

Staging now has **26 applied migrations**, including `20261206113300_harden_public_function_default_privileges.sql`. The new migration closes the default function EXECUTE gap without changing existing function grants. A temporary probe function was created inside a transaction and rolled back; it was not executable by `anon`, `authenticated`, or `PUBLIC`, while `service_role` retained execution. The existing two intended finance RPCs remain authenticated-only; organization creation and internal journal post/reversal remain non-callable from browser roles.

Direct catalog checks confirm 21/21 public tables have RLS; `anon` has no table grants; and `authenticated` has no `TRUNCATE`, `TRIGGER`, or `REFERENCES` table grants. Production remains unchanged at nine migrations.

On application/security head `85c100d6bdb24d2d262e757986613082fedf408a`, Actions runs **#465 and #466** passed: 26 migration files tracked, 48/48 Node tests passed (0 failed, 0 skipped), and Chromium smoke passed 2/2. The authenticated browser test verified the Staging workspace without REST writes and asserted 11 internal finance QA cases. This does not replace live Drive, password-reset, or company-data purchase acceptance.

## Current verification status — 6 December 2026

On release head `a3d63c1a75930ff83d793c47734d27c57355f25d`, GitHub Actions push run **#467** and pull-request run **#468** both passed. The current workflow validates all 26 tracked Staging migrations, 48/48 Node unit/regression tests (0 failures, 0 skipped), and 2/2 Chromium Staging browser tests. The authenticated Staging journey also verifies 11 internal finance QA scenarios, checks that requests use the Staging Supabase project, and asserts no REST write requests.

This is source-code and read-only Staging browser validation. It does not create a purchase invoice or change company master data. Live Apps Script/Drive upload and second-device restore, stale-version conflict, password recovery email/link, Auth redirect/template review, manual Leaked Password Protection review, company-data invoice acceptance and device-level PWA acceptance remain external gates. Production remains unchanged at 9 migrations; Staging has 26. PR #5 remains Draft.

## Finance regression follow-up — 6 December 2026

A targeted regression was added for unlinked daily labor. Labor is stored separately from general expenses, so it previously escaped the unallocated operating-cost blocker at cycle close. It is now included in the same close-review list when dated within the cycle period; pre-opening labor remains company-level. The new internal QA scenario verifies that the cycle cannot close while shared labor remains unallocated and that the labor still appears in whole-farm P&L.

The authenticated Staging browser assertion now checks **12** internal finance QA scenarios. Fix commit: `43b202259b2c6d64fc2a643e1f0b12cfa249e56b`; browser assertion commit: `1dfbb0fa310443dcac17535d635004ea01240724`.

## Latest verified release-candidate validation — 6 December 2026

Current release branch head: `e6704f540707912063d96906e20aaa07aa374566`.

- GitHub Actions push run **#485** and pull-request run **#486** both completed successfully on this exact head.
- All **26** tracked Staging Supabase migration files were present.
- **48/48** Node/Supabase/migration-planner unit and regression tests passed; zero failed and zero skipped.
- Chromium Staging browser smoke passed **2/2**: application shell loaded without JavaScript exceptions, and the authenticated Staging owner journey loaded the Cloud Purchases workspace.
- The authenticated browser journey ran all **12** selected internal finance QA scenarios, including the unlinked daily-labor close blocker. The Playwright test passed only when all 12 were present and passed.
- Browser traffic remained on the Staging Supabase project; the authenticated journey asserted zero REST write requests. No company records were created or changed.
- The latest code correction aligns the legacy overhead-QA assertion with the current blocker message and preserves exception stack details in the diagnostic result. Commit: `e6704f540707912063d96906e20aaa07aa374566`.
- PR #5 remains open and Draft, targeting `test/staging-browser-smoke`. No merge, Production migration/data/Auth change, Pages change, or Apps Script deployment change occurred.

These results establish passing CI and a read-only authenticated Staging browser journey only. Live Drive upload/restore/conflict, live password recovery, real company-data invoice acceptance, device PWA acceptance, accounting sign-off and Production cutover remain open gates. Partner snapshots remain pending calculations, not approvals or payments.


## Cycle-close date-scope regression — 6 December 2026

An active cycle may have a planned end date later than the date it is actually closed. Close preview and close snapshot now scope unallocated general OPEX and daily labor through the effective close date, rather than the planned future end date. This prevents future-dated company costs from blocking a close prematurely. Linked cycle transactions dated after the effective close date continue to be rejected by the existing scope guard.

New QA scenario: `V7.2 QA: التكاليف العامة المستقبلية لا تعطل إغلاق الدورة قبل تاريخها`. The authenticated browser smoke now requires **13** selected finance QA scenarios, all passing.

Application fix `aac8f3a48eaac526dfed29f4f411e2f500f5f2ae`; browser assertion `1aefa2c5ff48983fcef764437360788d7bb2ed08`. GitHub Actions push **#492** and pull-request **#493** both passed on the exact code/test head `1aefa2c5ff48983fcef764437360788d7bb2ed08`. The authenticated Staging browser journey remains read-only and made zero REST table-write requests. No Production, Pages or Apps Script changes occurred.

PR #5 remains Draft; live acceptance and Production cutover gates remain open.


## Closed-cycle date consistency follow-up — 6 December 2026

The effective close date is now also persisted as `profitAllocationSnapshot.closeDate`. Cycle metrics for a closed cycle reuse that saved date instead of reverting to its planned future end date. This keeps later cycle views consistent with the immutable close snapshot and prevents future-dated unlinked OPEX/labor from reappearing in the closed-cycle overhead review.

The regression scenario now verifies all three outcomes: future shared costs do not block an earlier close, the effective date is saved in the snapshot, and closed-cycle metrics continue to exclude costs dated after that saved close date.

- Fix commit: `9b39a0095e191b58e764542281baa004ce06e7d3`.
- GitHub Actions push **#498** and pull-request **#499** both passed on this exact code head.
- The migration completeness, inline JavaScript/auth safeguard, Node/Supabase/migration-planner test, and Chromium Staging smoke steps all completed successfully. The browser test requires all **13** selected finance QA scenarios to pass.
- The authenticated Staging browser journey remains read-only; no Production, Pages, or Apps Script changes occurred.

PR #5 remains Draft. Live acceptance, accounting-policy sign-off, and Production cutover remain separate gates.


## Daily feed-cost integrity correction — 6 December 2026

A review found that daily logs could record feed quantity without linking a stock item and without recording any feed cost. In that path the cycle profit engine counted the feed quantity for FCR but used a zero feed cost, overstating the apparent cycle result. The feed-item selector also contained an unconditional filter clause, so unrelated inventory items could appear as feed choices.

Corrections:
- If a daily log deducts a selected feed item from stock, feed cost is calculated from the selected warehouse's current MWAC average and the linked stock movement remains the source of inventory reduction.
- If feed is recorded without a stock deduction, the user must enter the total feed cost for that day; a positive feed quantity with no stock item and no positive manual cost is rejected atomically.
- The daily-log modal exposes the manual cost field only when no stock item is selected.
- Feed choices are limited to items whose category or name identifies feed, instead of showing every inventory item.
- Editing a stock-linked daily log continues to replace the linked stock movement rather than duplicate it; regression checks now also verify that the feed cost in cycle metrics changes with the edited quantity.

Added QA scenario: `V7.2 QA: اليومية دون خصم مخزن تتطلب تكلفة علف يدوية`. The Staging browser test now requires **14** selected finance QA scenarios to be present and passing.

- Application change: `cb29d5ac6f1c10baaea0c2f745a0dea590e26a97`.
- Finance regression tests: `d90a0f6b0efc42e6469452275cb264a404f90688`.
- Browser assertion: `2b6a3ec3b58850ae7ebd3a67aea4ac8adeb416ae`.
- GitHub Actions push **#507** and pull-request **#508** both passed on exact head `2b6a3ec3b58850ae7ebd3a67aea4ac8adeb416ae`.
- CI reported **48/48** Node/Supabase/migration-planner tests passed, **0** failed; Chromium Staging smoke passed **2/2**. The authenticated browser test asserts all 14 selected finance QA scenarios pass and remained read-only.

This does not settle accounting treatment for feed/chick/WIP valuation, shared overhead, COGS, mortality or depreciation. No Production, Pages or Apps Script changes occurred. PR #5 remains Draft and unmerged.

## Latest finance QA browser coverage — 6 December 2026

The authenticated, read-only Staging browser journey now selects and requires **24** finance regression scenarios, including:
- Chronological customer/supplier statements and opening-balance reconciliation.
- Refusal to delete a customer or supplier with opening balances, invoices or party payments.
- Rejection of unsupported customer receipts recorded as direct partner funding.
- Same-day MWAC ordering where feed consumption precedes a later purchase receipt.
- Existing cycle-close, purchase-stock-shortage, invoice-overpayment and closed-cycle sales protections.

The latest PR validation is Actions run **#569** on application commit `38fe84f1ae3006933e36408ca5475222adfdc635` and browser assertion commit `2008caab30d7e9a8463f7564b789d763768d5287`: **48/48** Node/Supabase/migration-planner tests passed, Chromium smoke **2/2** passed, all 24 selected finance QA scenarios passed, and the authenticated journey asserted zero REST write requests.

This remains read-only Staging browser validation. It does not substitute for live Google Drive upload/restore/conflict acceptance, password recovery, or a real company-data multi-line purchase.

## Finance QA coverage extension — 6 December 2026

The authenticated, read-only Staging smoke now requires **35** selected finance QA scenarios. The latest additions verify:
- Unassigned cash/general sale and purchase balances remain visible as separate receivables/payables in the Balance Sheet and are included in total assets/liabilities.
- Invalid non-empty customer/supplier references are rejected while intentionally blank cash/general party references remain supported.
- Posted financial and stock movements reject invalid or future dates, preventing a future-dated stock receipt from increasing today's available MWAC stock.

Latest integrated PR head: `d03de932f9898acac0b88755e4c24f1415ba0e23`. Exact-head PR Actions run **#635** passed: **48/48** Node/Supabase/migration-planner tests, Chromium smoke **2/2**, all **35** selected finance QA scenarios, and the authenticated read-only journey's zero-REST-write assertion.

### Orphan payment coverage — 6 December 2026

The unassigned-balance regression also nets historical party payments whose party master record is missing. It verifies that unresolved customer receipts reduce unassigned receivables or become customer advances, and unresolved supplier payments reduce unassigned payables or become supplier advances. Both advance balances are included on the appropriate Balance Sheet side.

Application commit: `b78eb796285af1ba07cfaa52280dfa09a6884ff7`; browser assertion commit: `9f6cae8750c895c1a39fbafeb71fe69652cf189d`. Exact-head PR Actions run **#621** is pending.

### Unknown-party identity isolation — 6 December 2026

The suite now verifies that balances for different unresolved customer/supplier IDs are not netted against one another; blank references form their own bucket. It covers unknown receivables/payables and advance balances. Total finance QA coverage is **35** scenarios. Latest PR head `d03de932f9898acac0b88755e4c24f1415ba0e23`; Actions run **#635** passed.


### Manual cash and bank movement controls — 6 December 2026

Manual treasury and bank movements now use the same atomic transaction boundary as the other financial write paths. The service validates the transaction date (including rejecting future dates), movement direction, positive amount, and selected account before writing. It creates the movement and audit record together; the UI no longer mutates the cash/bank arrays or saves them through a separate non-atomic path.

The in-app isolated finance QA suite adds coverage for valid treasury deposits/withdrawals and bank deposits, resulting balances, audit records, and rejection-with-no-side-effects for future dates, missing accounts, invalid directions, zero amounts, and a simulated local-storage save failure that must roll back both the movement and audit record. A dedicated CI regression test checks that the UI delegates to the atomic service and that all validation gates remain present. These changes do not enable cloud purchases or write to Production.


The authenticated read-only Staging browser journey now executes the new manual cash/bank QA scenario as part of its selected finance suite. The expected selected scenario count is **36**; the test still asserts zero REST write requests. The scenario uses isolated in-memory fixtures and does not create or modify Staging company data.


### Customer and supplier opening-balance controls — 6 December 2026

Creating a customer or supplier now uses an atomic transaction service instead of directly mutating the master-data arrays and calling local storage separately. The service preserves the signed opening-balance convention (positive receivable/payable, negative customer/supplier advance), validates numeric input, and records the creation in the audit log. Save failure rolls back both the party and its audit record.

The in-app QA suite and authenticated read-only Staging browser journey add a selected scenario for customer advances, supplier payables, statement presentation, overpayment classification as customer/supplier advances, cash effects, P&L non-duplication, invalid input rejection, and simulated local-save rollback. The selected finance QA suite now expects **40** scenarios. A new isolated multi-line purchase scenario checks two item lines, item-level quantities and MWAC, editing the same invoice while switching settlement from treasury to bank, and deleting the invoice with all linked stock and bank effects reversed. No live Staging company records are created or changed.


## Current finance smoke selection — partner and inventory deletion safeguards

The selected finance QA set now contains **52** scenarios. It includes the V7.17 outgoing-only direct-partner funding guard, the V7.18 inventory-item history protection, and the V7.19 partner identity/capital/loan history protection. The authenticated browser journey remains read-only and must emit zero Supabase REST write requests. This selected-QA count is a local regression gate, not live company transaction acceptance.

## V7.19 CI evidence — 8 December 2026

Application commit `fece769b2927b749b23455a29db4b2e3dbdb29e6` passed Push #784 and PR #785: **83/83** Node tests, **2/2** Chromium Staging browser checks, and **26/26** tracked Staging migrations present. The browser smoke selects **52** Finance QA scenarios, including the partner deletion history guard. The journey remains read-only.

## V7.17 CI evidence — 8 December 2026

Commit `8141be19accd45ed1ad0426b268adcd06e9a5583` passed Push run #769 and PR run #770: Node/Supabase/migration-planner tests 80/80, Chromium browser checks 2/2, all 26 tracked Staging migrations present. The authenticated Staging journey is still read-only and checks for zero Supabase REST writes. V7.17 is one selected in-app finance QA scenario within the 50-case browser assertion. These results do not certify live company transaction acceptance, invoice allocation, COGS, or Production readiness.


## V7.18 — inventory item deletion integrity

Inventory item deletion is now a guarded atomic transaction. It is rejected if the item appears in a purchase invoice line, stock movement, warehouse transfer, inventory batch, or any cycle's feed log, or if it has a non-zero current/opening quantity. This preserves stock cost and movement history referenced by reports and production records. An unused zero-quantity item can still be deleted. The service also records the item name in the audit trail, and the UI displays rejection reasons without losing the current view.

The V7.18 in-app QA test creates isolated references across all protected collections, verifies that the deletion is rejected without modifying any source record or audit history, then verifies that a clean unused item can be deleted. The authenticated browser smoke includes this test and now requires **51 selected finance QA scenarios**.

On application commit `496a6e8bc5edc01ea93c220e44121238bc9e65cc`, Push #778 and PR #779 both passed: **82/82** Node tests, **2/2** Chromium Staging browser tests, and **26/26** tracked Staging migrations. The Staging browser journey remains read-only and checks for zero Supabase REST write requests. These checks do not constitute live company-data purchase acceptance or Production release approval.

## Invoice balance reconciliation — V7.21

The current authenticated read-only Staging browser smoke selection increases to **53** finance QA scenarios. V7.21 verifies that customer/supplier balances, party statements, and balance-sheet receivables/payables all derive invoice outstanding amounts from total minus paid when those invoice fields are present. Legacy records without a total continue to use their stored remaining value. The IntegrityEngine warns about mismatched cached remaining amounts and does not modify invoice records.

This scenario runs against isolated in-memory fixtures. The authenticated Staging journey remains read-only and must continue asserting zero Supabase REST write requests.
**Latest application/test source verification — 8 December 2026:** source baseline commit `e271b63a4e435dbb5732c6d15d9f502c93ffc266` passed Push CI **#825** and PR CI **#826**. Node/Supabase/migration-planner tests: **85/85** passed; Chromium Staging browser tests: **2/2** passed; all **26/26** tracked Staging migrations were present. The browser test requires all **53/53** selected Finance QA scenarios to pass, verifies zero Supabase REST write requests, and checks for page errors. These results prove automated read-only Staging validation only; they do not replace live purchase acceptance or Production approval. The following documentation-only commit updates this evidence and does not change application/test source.

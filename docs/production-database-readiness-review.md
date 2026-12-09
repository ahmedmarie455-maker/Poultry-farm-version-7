# Production Supabase readiness review — 4 December 2026

## Scope

Read-only review of the connected production Supabase project and the current feature branch. No SQL was executed, no schema or Auth settings were changed, and no migration was replayed.

## Current database advisor results

### Security

- Three authenticated-callable `SECURITY DEFINER` RPCs were reported:
  - `public.create_organization(text,text)`
  - `public.post_journal_entry(uuid)`
  - `public.reverse_journal_entry(uuid,date,text)`
- These are intentional API entry points in the current design. The reviewed definitions check `auth.uid()`; journal posting and reversal additionally check the caller's organization role. Their fixed search paths and explicit grants were reviewed. Keep their bodies and grants under review whenever they change; do not treat the advisor warning as proof that the functions are safe by itself.
- Supabase Auth leaked-password protection is disabled. Enable it in the project's Auth password-security settings before treating this as production-ready.

### Performance

- The advisor reports nine foreign keys without covering indexes, mainly on production-cycle child tables and creator/user references. Add appropriate indexes in a reviewed follow-up migration after staging verification.
- It also reports 34 unused indexes. This project has very little observed workload, so do not remove these indexes based only on this early signal.

### Health

- No health advisor findings were returned at the time of review.

## Code/schema findings to resolve before cloud operational writes

1. **The browser data layer is read-only, but the database is not universally read-only.** RLS and grants currently permit selected authenticated roles to insert/update production cycles, daily logs, vaccinations, checklist items, master data, and stock movements. The UI does not currently integrate a complete operational write workflow, but a caller with a valid session can use the Data API where grants and policies permit it. Documentation must distinguish these two boundaries.
2. **Stock movement cycle reference is not organization-scoped.** `stock_movements.cycle_id` is a nullable UUID without a foreign key to `production_cycles(id, organization_id)`. The item and warehouse references are organization-scoped, but the cycle reference can be missing or point to a cycle outside the movement's organization. Add a composite foreign key (and its supporting index) before relying on cycle-level inventory reporting.
3. **Partner membership role mismatch.** The UI contains a `partner` role mapping, but the `organization_members.role` check constraint does not currently allow `partner`. Do not assign that role until a reviewed schema migration and role-policy decision support it.
4. **Storekeeper UI mapping corrected on this branch.** The UI previously treated the database `storekeeper` role as a viewer. It now maps the role to the warehouse section only, with add/edit capability limited by the existing UI permission gates. The database remains the authority; this UI mapping does not grant extra database privileges.

## Required follow-up

- Create/use a separate staging Supabase project and test migrations, RLS, RPCs, and operational writes there.
- Add the stock-movement cycle composite foreign key and missing FK indexes in a new reviewed migration.
- Decide whether `partner` is a supported membership role; if yes, add it deliberately with a defined permission matrix.
- Enable leaked-password protection in Auth settings.
- Keep financial document/payment/journal posting disabled until atomic, idempotent RPCs, accounting policies, and reconciliation tests are complete.

## Boundary

This review did not change the production project. The existing nine migration-history entries remain unchanged. The PR remains Draft and must not be merged or deployed based solely on passing static CI.

## Staging environment update — 4 December 2026

A separate Supabase project named **Mar3y ERP Staging** was created in the same Supabase organization and region (`eu-west-1`). Project ref: `kdzuqqxrykbugpovvbgj`. It reached `ACTIVE_HEALTHY` with an empty migration history before setup.

All nine tracked migrations were applied successfully to this new staging database in order. A tenth staging migration, `20261204164341_enforce_cycle_scope_and_index_foreign_keys.sql`, was then applied successfully. It adds the organization-scoped composite foreign key from `stock_movements(cycle_id, organization_id)` to `production_cycles(id, organization_id)`, plus indexes covering the nine previously unindexed foreign keys and the new cycle reference.

The new composite foreign key was queried after migration and confirmed present with `ON DELETE RESTRICT`. The post-migration performance advisor no longer reports unindexed foreign keys. It reports unused indexes only; these are expected on a fresh staging database with no workload and are not grounds for removal.

Important migration-history detail: Supabase's `apply_migration` tool initially assigned execution-time version identifiers to the first nine staging entries. After all SQL had applied successfully, the staging-only migration metadata was reconciled to the exact original production version/name pairs, without changing any stored SQL statements or rerunning schema migrations. The tenth migration uses its exact returned version (`20261204164341`) and its matching repository filename. The resulting staging migration list now matches the nine production version/name pairs and includes the tenth reviewed migration.

The production project was not modified. No Auth password-security setting was changed. The `partner` role remains intentionally unsupported by the current database membership constraint pending a permission-matrix decision.


## Staging hardening update — 4 December 2026

The separate Staging project has since received and verified twenty-two tracked migrations. In addition to the organization-scoped stock-cycle reference and public table-grant hardening described above:

- The three public authenticated-callable `SECURITY DEFINER` RPCs now use the restricted `pg_catalog, auth, pg_temp` search path.
- All remaining public and private application functions with explicit search paths were hardened so none includes `public` in its search path.
- Trigger-only functions no longer grant execution to `PUBLIC`, `anon`, or `authenticated`; the cycle-start RPC is no longer executable by `anon`.
- The three advisor warnings for authenticated-callable `SECURITY DEFINER` RPCs remain intentionally visible because these are authenticated API entry points. Their grants and authorization checks must continue to be reviewed; the warning is not being suppressed.
- Staging's leaked-password protection remains disabled. It is still a security-readiness item and was not changed through this work.
- The latest GitHub Actions validation passed on the current feature branch, including JavaScript parsing, auth regression checks, migration-history completeness, and unit tests.

These changes are Staging-only. The Production project and its Auth settings remain unchanged.


## Additional Staging hardening — 4 December 2026

- Migration `20261204175231_restrict_partner_financial_visibility.sql` restricts partner ownership and profit-share reads to owner, admin, and accountant roles.
- Migration `20261204175330_restrict_financial_read_visibility.sql` restricts reads of the chart of accounts, accounting periods, journal headers, and journal lines to the same finance roles. This closes direct Data API reads that UI navigation permissions alone could not protect.
- Migration `20261204180145_make_journal_posting_idempotent.sql` makes retries of an already-committed journal post return the existing journal ID after authorization, without creating another audit event.
- All twenty-two migration versions are tracked in the feature branch and applied in Staging. The latest CI run must pass on the final PR head before considering this branch validated.
- Staging verification after the finance read-policy changes: 21 public tables have RLS enabled, zero anon table grants, and zero public/private application functions with an explicit search_path containing `public`.

These additional changes are Staging-only. The connected Production project was not changed, migrated, or deployed. The PR remains Draft. The Auth leaked-password protection warning and live recovery-email test remain unresolved.


## First purchase command and inventory mapping — Staging only

Three further migrations (versions `20261204180834`, `20261204181433`, and `20261204181618`) add a narrow atomic purchase invoice command, purchase FK indexes, and a finance-only inventory-account mapping RPC.

- Staging now has 21 public tables with RLS enabled, zero anon table grants, and zero application functions with explicit `search_path` containing `public`.
- Purchase invoice header/line tables expose SELECT only to authenticated finance roles; direct INSERT/UPDATE/DELETE grants are revoked. The write path is the validated SECURITY DEFINER purchase RPC.
- The purchase RPC atomically creates the purchase document/lines, stock receipts, balanced posted journal, and audit records. It checks finance membership, same-organization supplier/partner/cycle/item/warehouse references, configured active/postable inventory account, and an open accounting period. Same-key/same-payload retry returns the original result; same key with changed payload is rejected.
- Supported accounting is limited to inventory debit, partner capital 3100 for personally funded amount, and supplier payable 2110 for the unpaid remainder. Cash/bank purchase payment is not supported yet; treasury account mapping and payment allocations remain unimplemented.
- Finance-only inventory mapping is restricted to owner/admin/accountant and logged. A rollback-only Staging test succeeded for the mapping; a temporary storekeeper role was denied. Purchase RPC integration tests passed with a two-line invoice EGP 320, two stock movements, balanced 320/320 journal, EGP 100 partner capital, EGP 220 supplier payable, one audit event and no duplicates on retry. All fixtures were rolled back and verified absent.
- At the time of this historical note, the RPC transaction client had not yet been connected to the Purchases UI. **Superseded by the 6 December 2026 Release Candidate update below:** the explicit Staging route now renders a separate Cloud Purchases UI and its invoice form calls the Supabase purchase RPC. The Production-default Purchases route remains local; there is no general cloud sync for all financial operations.
- The performance advisor no longer reports unindexed foreign keys for the new purchase tables after nine supporting indexes were added. Remaining unused-index notices reflect the nearly empty Staging workload and are not grounds for deletion.
- Security Advisor now shows five authenticated-callable SECURITY DEFINER function warnings, including the purchase and inventory-mapping RPCs, plus the unchanged leaked-password-protection warning. These endpoints are intentionally available only to authenticated users and enforce role checks internally; keep reviewing the bodies and grants.

These changes are Staging-only. Production remains at nine migration-history entries with no schema/auth changes, and the PR remains Draft/unmerged.


## Partner contribution precision guard

Migration `20261204182233_guard_purchase_partner_amount_precision.sql` adds a server-side trigger on purchase invoice headers. It checks the original request payload before accepting the rounded numeric column value, rejecting partner-funded amounts with more than two decimal places or a payload/value mismatch. This closes a direct-RPC input gap that a browser-only decimal validator could not enforce. A rollback-only Staging test submitted EGP 100.123; the RPC rejected it and no invoice or journal remained. The trigger function has no EXECUTE grant for anon or authenticated users; it only runs as a table trigger.


## Staging-only application service gate

The app-level `AuthService` now exposes `createCloudPurchaseInvoice`, `setCloudInventoryAccountMapping`, and `listCloudPurchaseInvoices`. The write wrappers hard-stop unless `?backend=staging` is explicitly selected, derive the organization ID from the active membership (rather than trusting a form-supplied organization), and require owner/admin/accountant membership. The shared transaction client remains loaded in the app shell and the service worker cache was bumped to v18. This is still a service/API integration only: the legacy Purchases screen has not been connected to these methods.


## Release Candidate update — 6 December 2026

This section supersedes the earlier historical description of the Purchases UI and migration counts above.

- The Staging Purchases route is connected to the Cloud Purchases screen and multi-line invoice form. The form calls the Supabase transaction service and atomic purchase RPC. The Production-default Purchases route remains on the local ledger; this does not mean all finance operations are cloud-synced.
- The Staging browser test verifies authenticated login and read-only loading of the cloud workspace. It does not create a real invoice. Company-approved supplier, partner, warehouse, inventory-item and finance-approved account-mapping records must be present before browser invoice acceptance.
- A rollback-only Staging SQL integration test verified one atomic purchase, balanced journal lines, stock movements, audit record and same-key idempotency. The transaction was rolled back and left no test records.
- Staging has 25 applied migrations and the Release Candidate tracks all 25. Production remains at 9; no Production migration was applied. Reconcile migration history, back up Production, inspect all outstanding changes and rehearse the exact migration plan in Staging before any Production cutover. Do not blindly run `supabase db push`.
- The latest code validation before this documentation refresh was GitHub Actions #411 on commit `c26068a0c1702034ce673bc023372418949e827a`: 47/47 Node tests passed, all 25 migration files were tracked, and Chromium smoke tests passed 2/2. The current documentation-only follow-up commit is undergoing its own CI run.
- Live Google Drive acceptance, live password recovery, leaked-password protection review, device icon acceptance, and accounting policy sign-off remain open. The existing Apps Script deployment, URL and token must remain unchanged.
- The cycle-close allocation record is a pending operational snapshot only. The present net-profit basis is not a completed statutory profit model; overhead, feed/chick/WIP valuation, COGS, mortality and loss-sharing policies remain to be agreed. No partner payment should be made from the pending snapshot.


## Read-only schema preflight — 6 December 2026

The connected Production and Staging projects were compared using read-only Supabase metadata queries. Neither project was modified.

- Both projects are `ACTIVE_HEALTHY` and use PostgreSQL 17.12.
- Production has 19 public application tables; Staging has 21. The only additional Staging tables are `purchase_invoices` and `purchase_invoice_lines`. The only column difference across the 19 common public tables is Staging's `inventory_items.inventory_account_key`. RLS is enabled on all 19 common tables in both projects.
- The 16 migration versions not yet applied to Production therefore include the two new purchase tables, the inventory mapping column, the atomic purchase/mapping functions, supporting indexes, tenant-scope constraint, function hardening, and permission/policy changes.
- Production currently has 1 production-cycle row, 37 chart-of-account rows and 1 accounting-period row. It has 0 inventory items, partners, suppliers, warehouses, stock movements, journal entries and journal lines. Do not treat Production as an empty database: preserve the existing organization, membership, farm/shed/cycle and chart-of-account records.
- A read-only integrity check found 0 orphaned stock-movement cycle references and 0 production cycles without an organization in both projects. The cycle-scope foreign key migration has no currently detected orphan rows to reject.
- Production Security Advisor currently reports three authenticated-callable SECURITY DEFINER functions (`create_organization`, `post_journal_entry`, and `reverse_journal_entry`) plus Leaked Password Protection Disabled. The Staging migrations revoke browser execution of the three internal functions; Staging retains only the two intended authenticated purchase/mapping RPC warnings, plus the same leaked-password warning.
- This is a useful preflight, not a Production migration approval. Take and verify a backup, reconcile the live migration ledger, review all 16 SQL migrations in sequence, rehearse on Staging, and test the Production feature activation separately before cutover. The Cloud Purchases UI is hard-gated to Staging in the current app; applying the migrations alone will not enable it in Production.

## Release Candidate verification update — 6 December 2026

The latest Release Candidate source/test head `0a101af654afb5487537cab6f6041207dfa67267` passed GitHub Actions runs **#442 (push)** and **#443 (pull request)**: all 25 Staging migration files were tracked; all 47 Node unit/regression tests passed (0 failed, 0 skipped); and Chromium Staging browser smoke passed 2/2. The browser journey was read-only and used Staging only. Its internal finance QA assertion covered 11 scenarios, including cycle-linked OPEX allocation and pre-opening company-level expenses.

This verification does not change the Production preflight decision in this document. Production still requires a verified backup, reconciliation of its migration ledger, ordered review/rehearsal of the outstanding Staging migrations, explicit approval, and a separately controlled activation/deployment plan. No Production migration, Auth configuration change, data write, or Pages deployment was performed by these checks. The nine main-only commits and publishing source also remain a separate cutover review item.

## Documentation-only CI follow-up — 6 December 2026

The tested application/test commit remains `0a101af654afb5487537cab6f6041207dfa67267`. Three documentation-only commits advanced the current branch head to `72413b8d78ede6f2f4d799f8ee45fdd0a1783240`; Actions runs **#448** and **#449** both passed on that head, rechecking the 25 migration files, 47/47 Node tests and 2/2 Chromium Staging smoke tests. The changes were confined to release documentation. They made no Production or Staging database/Auth setting changes and did not change Pages or Apps Script.

## Direct Production/Staging privilege comparison — 6 December 2026

A read-only PostgreSQL catalog comparison was run against both connected Supabase projects. No Production statement was executed other than SELECTs and a temporary function probe inside a transaction that was rolled back.

**Staging (26 applied migrations):**
- 21 of 21 public application tables have RLS enabled.
- `anon` has zero table grants.
- `authenticated` has zero `TRUNCATE`, `TRIGGER`, and `REFERENCES` table grants.
- Migration `20261206113300_harden_public_function_default_privileges.sql` was applied. A temporary `public` function created inside a transaction was not executable by `PUBLIC`, `anon`, or `authenticated`; `service_role` retained execution.
- The intended finance RPCs `create_purchase_invoice(jsonb)` and `set_inventory_item_account_mapping(uuid,uuid,text)` remain executable only by `authenticated`; browser execution of organization creation and journal post/reversal remains revoked.

**Production (9 applied migrations; unchanged):**
- 19 of 19 public application tables have RLS enabled.
- `anon` has no `SELECT`, `INSERT`, `UPDATE`, or `DELETE` table privileges and no anon/PUBLIC RLS policies were found.
- Production nevertheless retains `TRUNCATE`, `TRIGGER`, and `REFERENCES` grants for `anon` on 10 tables and for `authenticated` on all 19 tables. These non-CRUD grants are unnecessary for the application and should be revoked in the reviewed Production hardening sequence.
- A temporary function created in a rolled-back transaction was executable by `PUBLIC`, `anon`, and `authenticated` under Production's current default privileges. The Staging migration that removes global default EXECUTE and schema-specific anon/authenticated grants has not been applied to Production.

This does **not** show a current anonymous SELECT/INSERT/UPDATE/DELETE path through the table grants or an anon RLS policy. It does show least-privilege gaps and a default exposure risk for future public functions. Production must remain unchanged until a verified backup, migration-ledger reconciliation, ordered migration review/rehearsal, and explicit release approval are complete. Production has 17 migration records fewer than the 26-migration Staging candidate; do not run `supabase db push` blindly.

The Release Candidate's application/security head `85c100d6bdb24d2d262e757986613082fedf408a` passed Actions **#465/#466**: 26 migration files tracked, 48/48 Node tests passed, and 2/2 Chromium Staging tests passed. The 11 internal finance QA scenarios also passed. No Production schema/data/Auth change was made.

## Current cutover status — 6 December 2026

The Release Candidate head `a3d63c1a75930ff83d793c47734d27c57355f25d` is the current release integration branch. Staging has 26 applied migrations and all 26 are tracked. Production remains unchanged at 9 applied migrations, leaving 17 migration records for reconciliation and ordered review. No Production migration, data, or Auth change was made.

The current Production privilege findings remain: RLS is enabled on all 19 public application tables; there are no anon CRUD table grants or anon/PUBLIC RLS policies, but `anon` retains `TRUNCATE`, `TRIGGER`, and `REFERENCES` on 10 tables and `authenticated` retains those privileges on all 19. New functions created under Production's current defaults still inherit EXECUTE for `PUBLIC`, `anon`, and `authenticated`. Include both table-grant and function-default hardening in the reviewed migration sequence; do not apply these changes automatically.

The current branch's Actions runs #467 (push) and #468 (pull request) passed on the verified head: 48/48 Node tests, 2/2 Chromium Staging tests and 26 migration-file checks. The authenticated browser journey is read-only and includes 11 internal finance QA assertions. It does not constitute real invoice entry, live Drive/restore, email recovery or Production acceptance.

PR #5 remains Draft, open and targeted at `test/staging-browser-smoke`. `main`, GitHub Pages, Production schema/data/Auth and the existing Apps Script deployment remain outside this work. Obtain a verified Production backup, reconcile the actual migration ledger, review and rehearse all 17 migrations in order, and obtain explicit cutover approval before any Production change.

## Finance regression follow-up — 6 December 2026

The release candidate now blocks cycle close when daily labor has no cycle link but falls within the cycle's operating period. This closes a gap where general OPEX was blocked as unallocated but daily labor, stored in its own collection, could be omitted from the cycle profit snapshot. Pre-opening labor remains company-level. A dedicated internal QA scenario covers this behavior, and the authenticated browser assertion count is now 12.

Fix commit: `43b202259b2c6d64fc2a643e1f0b12cfa249e56b`; browser assertion commit: `1dfbb0fa310443dcac17535d635004ea01240724`. CI results for the updated head remain pending verification.
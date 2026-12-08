# V7 integration preflight — 8 December 2026

**Branch:** `integration/v7-mainline-merge-candidate`  
**Latest application/source sync:** `4c97761d5ef28b0bac5e7b230ea0b47fa93a6509`  
**Latest browser-test head:** `cec36045a0945c0d8774a025f690f706b36bd2f5`  
**Latest integration/documentation head:** `940334b631ae5780c99199f41e1f41f382186130`  
**Latest exact-head CI:** Push #970 and PR #971 — passed (96/96 Node tests, 2/2 Chromium tests)  
**PR:** [#7](https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/pull/7) — Draft / Open / Unmerged  
**Scope:** read-only CI, Supabase schema/ledger, security, backup, recovery and accounting review. No Production database/Auth/Pages change, no Apps Script deployment change, and no company transaction was created.

> **Document navigation:** Sections 1–9 preserve the original 8 December preflight snapshot. Sections 10–16 record subsequent live audits and implementation changes. Where historical sections report earlier migration counts or CI heads, the later sections and current header supersede them.

## 1. Exact-head CI

Latest integration head `213f317b86ac9526e5b4cea67652eae50d6a34be` passed both Push CI #867 and PR CI #868:
- Push #867: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48070358402
- PR #868: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48070369758

Both exact-head runs completed their `validate` jobs successfully. Each reports:
- 94/94 Node tests passed; 0 failed.
- Migration tracking passed for all 26 repository migration files.
- JavaScript/Auth safeguard validation passed.
- Chromium Staging smoke: 2/2 passed, including authenticated owner sign-in and read-only Cloud Purchases workspace load.
- Browser artifact upload found no files under `test-results/` or `playwright-report/`; the successful browser result remains valid, but no artifact archive was retained.

CI #865 on the immediately preceding application-source head `f2e2a30bfdfdfe7016f6dbaf1aae5f9b81bc186c` also passed 94/94 Node tests and 2/2 Chromium tests: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48069941306.

Historical comparison runs:

- Push CI #847: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48067867110
- PR CI #848: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48067881560
- Push CI #849 on documentation head `7d0681c836bdd3ddd7d2fa884d6cd32fd9a6223c`: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48068582845

Each run reports:
- 92/92 Node tests passed; 0 failed; 0 skipped.
- Migration tracking check passed for all 26 repository migration files.
- JavaScript/Auth safeguard validation passed.
- Chromium Staging smoke: 2/2 passed, including the authenticated owner read-only journey under `/staging/`.
- No page errors or Supabase REST write requests were observed by the browser test.

Push CI #849 was verified after completion: its single `validate` job succeeded; 92/92 Node tests passed (0 failed), all 26 migration files were tracked, static/Auth safeguards passed, and Chromium Staging smoke passed 2/2. The browser tests produced no files at the configured `test-results/` or `playwright-report/` paths, so no browser artifact archive was retained. This does not change the passing test result. A later documentation-only commit may trigger another CI run; its result must be checked separately.

## 2. Branch and PR safety

PR #7 remains Draft/Open/Unmerged. The preserved `main` tip is `1106dc7a351c476481964ef116d660615eb5e302`. The application/source baseline used by CI #849 is `24fabc12c96deb8fa5acdf5bdf930dbf04c3cc10`; subsequent commits updated release-preflight documentation only. Latest integration head `213f317b86ac9526e5b4cea67652eae50d6a34be` is independently validated by both Push CI #867 and PR CI #868. PR #7 remains Draft/Open/Unmerged.

The original branches and the dated `archive/2026-12-08/` preservation refs remain present. No branch deletion, force update, rebase, or merge was performed. The known `main` and `release/final-integration` tips remain unchanged.

## 3. Supabase ledger and schema comparison

Connected projects:
- Production: `blhdqgzewggpubfxycwj` — ACTIVE_HEALTHY, PostgreSQL 17.12.
- Staging: `kdzuqqxrykbugpovvbgj` — ACTIVE_HEALTHY, PostgreSQL 17.12.

Migration ledgers:
- Production: 9 applied entries.
- Staging: 26 applied entries.
- Candidate repository: 26 tracked migration files.
- Difference: 17 migration versions exist in Staging/repository but are not recorded as applied in Production.

The live public-schema comparison confirms this is also a physical schema difference, not merely a ledger-label discrepancy:
- Production: 19 public base tables.
- Staging: 21 public base tables.
- Staging-only tables: `purchase_invoices`, `purchase_invoice_lines`.
- Staging-only column: `inventory_items.inventory_account_key`.

The Production purchase tables do not exist. Do not assume that the 17 pending migration records can be blindly applied or that Production is empty. Read-only counts confirm Production currently contains 1 production cycle, 37 accounts and 1 accounting period. Staging contains 0 cycles, 37 accounts, 1 accounting period and 0 purchase invoices.

All reported public tables in the two environments have RLS enabled. The full column/constraint/policy diff, data compatibility review, backup proof and rehearsal are still required before a Production migration plan can be approved.

### Production SECURITY DEFINER inventory

A live read-only query confirms three authenticated-executable SECURITY DEFINER functions remain in Production:
- `public.create_organization(text,text)`
- `public.post_journal_entry(uuid)`
- `public.reverse_journal_entry(uuid,date,text)`

They are not executable by `anon`; however, they remain callable by `authenticated` and use the older `search_path=pg_catalog, public, auth, pg_temp`. Staging revokes authenticated execution on these three functions and instead exposes two intended, finance-role-checked command RPCs:
- `create_purchase_invoice(jsonb)`
- `set_inventory_item_account_mapping(uuid,uuid,text)`

The two Staging SECURITY DEFINER warnings are intentional API boundaries and must be assessed by their internal authorization checks, not silenced blindly. Production hardening is among the pending migration effects and must be rehearsed against the existing Production data.

Supabase Issues currently report the accepted Leaked Password Protection warning in both environments. The owner has chosen to remain on the Free plan; this is an accepted limitation. Do not upgrade the plan or change Auth settings for this finding.

## 4. Google Drive backup revision guard

The integration-branch Apps Script source now validates the incoming `_lastSavedAt` as a positive safe-integer JSON number before Drive folder/file creation or backup Script Property mutation. Missing, null, zero, negative, numeric-string, non-numeric, non-finite and unsafe-integer revisions return `INVALID_BACKUP_REVISION`. Corrupt stored revision metadata returns `INVALID_STORED_BACKUP_REVISION`; stale positive revisions preserve the existing `STALE_BACKUP` conflict contract. Equal revisions remain accepted for legacy retry compatibility and can still create duplicate files; a stable backup ID is a future idempotency improvement.

The mock-Drive Node harness now verifies malformed input rejection, unchanged file count/latest pointer/revision, restore continuity, and validation before folder creation. Push CI #849 passed 92/92 Node tests, including this matrix. The latest exact-head Push CI #865 subsequently passed 94/94 Node tests and 2/2 Chromium smoke tests. This is automated source-level verification only, not proof against the live deployed Apps Script.

**The deployed Apps Script project, deployment, URL, token and Script Properties remain untouched.** The user has now authorized source/deployment changes. Before live deployment, preserve the existing deployment configuration and Script Properties, back up the deployed source, then perform controlled ping/upload/restore/stale/malformed-revision acceptance. Live upload/restore/stale-revision acceptance remains open.

## 5. Password recovery

Static review and regression tests confirm:
- reset redirect preserves the current path and query string, including `?backend=staging`;
- the Supabase client enables `detectSessionInUrl`;
- only the `PASSWORD_RECOVERY` event opens the reset modal;
- the new password and confirmation are validated before update;
- the recovery session is cleared only after a successful password update;
- failed updates keep the form retryable;
- forgot-password success messaging does not disclose whether an email exists.

The regression suite is static/contract coverage, not proof of a delivered email or a working one-time link. The live Staging email → link → password update → fresh sign-in acceptance remains outstanding. It requires an operator with access to the test mailbox; no recovery email was triggered in this preflight.

## 6. Accounting-policy review

Confirmed implementation rules:
- Cycle link is optional for company-wide/pre-opening/equipment transactions.
- CAPEX is excluded from operational cycle profit; pre-opening OPEX remains whole-farm expense and is not silently charged to the first cycle.
- In-period unlinked non-CAPEX OPEX is treated as unallocated overhead and blocks cycle close until assigned/split without changing total cost.
- Partner-paid company costs/assets/deposits are capital contributions recorded once; genuine partner loans remain liabilities.
- Default management allocation is 25% of positive cycle net profit, configurable and snapshotted.
- Remaining profit is allocated by positive, unrepaid partner capital at cycle close, not fixed ownership/profit-share percentages.
- Loss sharing is not inferred; pending profit snapshots are not approvals, payables, GL postings or payments.

The active close-preview and snapshot call sites in both `index.html` and the synchronized `staging/index.html` use `PartnerAllocationEngine.calculateByCapital`. The legacy `calculate` export accepting explicit `profitSharePct` remains present and is covered by a separate legacy test file; no active cycle-close call site was found using it. Legacy `profitSharePct` fields are still normalized/read in partner records and compatibility/reporting paths, so do not delete the fields or API without a broader data-compatibility review. This audit made no allocation-code changes. Keep capital-based allocation as the only active cycle-close path while separately planning any deprecation.

Still not approved/accounting-ready:
- shared overhead allocation basis;
- chick/feed/medicine WIP valuation and cost layers;
- formal COGS release from WIP;
- mortality valuation and accounting;
- depreciation method/useful lives/start dates/residual values;
- legal loss-sharing arrangement;
- accountant/tax treatment and contractual nature of management compensation.

Do not implement guessed formulas or post statutory journal entries for these items. The management P&L remains an estimate until those policies are approved.

## 7. Safe Production cutover sequence

Production remains untouched. A future cutover requires all of the following in order:

1. Freeze and record the exact candidate commit and confirm all original/archive refs are preserved.
2. Obtain a fresh Production backup through the approved owner-operated process; verify the backup is restorable, not merely that a backup job returned success.
3. Export a schema-only and data-aware preflight from Production and Staging. Reconcile all 17 migration versions, object definitions, grants, RLS policies, triggers, functions, indexes, constraints and existing row dependencies. Explain the existing Production cycle/accounting data.
4. Rehearse the exact ordered migrations against a representative isolated database copy with Production-like data. Record before/after schema checksums, row counts, constraints, RPC privilege matrix, rollback/restore plan and application compatibility.
5. Do not use a blind `supabase db push`. Apply only reviewed, ordered migrations after reconciliation and explicit release approval.
6. Deploy the app only after the database cutover is verified. Keep Production Cloud Purchases behind its explicit feature/environment guard until a separate Production acceptance decision.
7. Run read-only post-cutover checks first: Auth sign-in/recovery, RLS role matrix, cycle/ledger read integrity, account mapping, inventory reads, backup health and PWA/service-worker update.
8. Only then run separately approved controlled financial write acceptance with approved test data and reconciliation evidence.
9. Keep a rollback decision owner, maintenance window, last-known-good app SHA, database restore point and stop conditions documented before execution.

## 8. Open acceptance gates

- [x] Implement and automate source-level fail-closed Apps Script stale-revision validation on the integration branch; CI regression matrix passed. Keep the live deployment acceptance gate below open.
- [ ] Back up and deploy the Apps Script correction to the existing deployment, then verify live Google Drive upload, second-device restore and stale/invalid revision rejection. Preserve URL, token and Script Properties.
- [ ] Live Staging password recovery email/link/reset/fresh sign-in.
- [ ] Approved Staging test master data and explicit authorization before any real invoice test; current browser CI is read-only.
- [ ] Accounting approval for overhead, WIP/valuation, COGS, mortality, depreciation, loss-sharing and management-compensation treatment.
- [ ] Full Production schema/data/ledger/grant reconciliation and verified restorable backup.
- [ ] Representative migration rehearsal and rollback rehearsal.
- [ ] Production cutover and GitHub Pages publication approval.
- [ ] Real-device PWA acceptance after publication.

## 9. Explicitly unchanged

- No Production SQL, migration, Auth, RLS, row data or settings changes.
- No Supabase plan upgrade or Leaked Password Protection change.
- No Apps Script source/deployment/URL/token/Script Properties changes.
- No Staging purchase invoice or company transaction created.
- No GitHub Pages publication or PR merge.
- No accounting policy was invented or newly approved.

## 10. Fresh Production ↔ Staging catalog and privilege diff — 8 December 2026

A new read-only catalog comparison was run against the connected Production (blhdqgzewggpubfxycwj) and Staging (kdzuqqxrykbugpovvbgj) projects. No SQL DDL, DML, Auth, RLS, or migration operation was executed.

### Migration and schema inventory

- Migration ledger: Production 9, Staging 26. The first nine version/name pairs match; 17 later migrations are Staging-only and require ordered Production review.
- Public tables: Production 19, Staging 21. The only Staging-only tables are purchase_invoices and purchase_invoice_lines.
- Public columns: Production 235, Staging 269. The only column present in Staging but absent in Production outside the two new purchase tables is nullable inventory_items.inventory_account_key.
- Constraints: Production 143, Staging 170. The Staging catalog contains all Production constraints plus 27 additional constraints, including the organization-scoped stock_movements(cycle_id, organization_id) foreign key and the purchase document/line constraints.
- Indexes: Production 90, Staging 118. The Staging catalog contains all Production indexes plus 28 additional indexes for cycle-child references and purchase-document access/foreign keys.
- All 19 Production public tables and all 21 Staging public tables report RLS enabled.

### RLS policy differences

Staging has 57 public RLS policies versus 55 in Production. Five existing broad member-read policies are replaced in Staging with finance-role-only SELECT policies on partners, accounts, accounting_periods, journal_entries, and journal_lines.

Staging also adds finance-only SELECT policies for the two purchase tables. These are material access-control changes and must be verified against the real Production role matrix before cutover; passing the owner-only browser smoke is not sufficient proof for every role.

### Table and function privilege differences

The live information-schema comparison reports 157 explicit table grants in Production versus 76 in Staging. Production still exposes explicit anon table privileges including REFERENCES, TRIGGER, and TRUNCATE, and authenticated still has REFERENCES, TRIGGER, and TRUNCATE on application tables. Staging revokes all table/sequence privileges from anon and removes TRUNCATE, REFERENCES, and TRIGGER from authenticated.

Production also still grants authenticated execution on create_organization, post_journal_entry, and reverse_journal_entry; its trigger guard functions retain PUBLIC execution. Staging revokes those API grants and trigger-function grants. The Staging application transaction client contains direct RPC calls only for create_purchase_invoice and set_inventory_item_account_mapping; repository app shells and the Supabase data layer contain no direct calls to the three revoked RPCs. create_purchase_invoice invokes journal posting inside its SECURITY DEFINER transaction boundary.

Staging narrows inventory_items INSERT/UPDATE to explicit column-level grants and keeps inventory_account_key finance-controlled through its RPC. Production's current broad table-level INSERT/UPDATE grants on inventory_items remain a cutover hardening item.

### Existing Production data and implications

The catalog row counts confirm Production is not an empty target: it currently has 1 organization, 1 membership, 1 farm, 1 shed, 37 accounts, 1 accounting period, and 1 production cycle. Staging has 1 organization, 1 membership, 37 accounts and 1 accounting period, but no farm/shed/cycle data. Neither environment currently has journal entries, journal lines, stock movements, or purchase invoices in the inspected tables.

The existing Production cycle and accounting data must be preserved. The stock-movement composite-FK migration currently has zero Production stock-movement rows to validate, but this does not replace a complete preflight and migration rehearsal. The 17 migrations are not a single undifferentiated batch: they include new constraints/indexes, broad grant revocations, narrower finance-read RLS policies, SECURITY DEFINER search-path changes, function EXECUTE revocations, new purchase tables/RPCs, and default function-privilege hardening.

### Cutover blockers confirmed by this comparison

1. Rehearse all 17 migrations in exact order against a representative Production-like copy, including existing organization/accounting/cycle data.
2. Verify the authenticated role matrix for owner, admin, accountant, farm_manager, storekeeper and viewer after the RLS and grant changes. The current browser CI is an owner-only read-only journey.
3. Confirm any external integrations or operational clients do not rely on the Production grants being revoked, especially inventory_items table-level writes or the three RPCs being withdrawn.
4. Verify function ownership and effective EXECUTE privileges after migration, including the SECURITY DEFINER purchase RPC's internal call to journal posting.
5. Produce and restore-test a fresh Production backup before any migration execution.

This is a catalog-level diff, not a migration rehearsal, backup proof, or release approval. Production remains unchanged; no migration was applied.
## 11. Confirmed live function-body drift — production-cycle start

A further read-only comparison of live PostgreSQL function definitions found a behavioral mismatch not explained by the 17 pending Staging migrations.

- Production and Staging both record migration 20261203214821 (add_actual_cycle_stocking_and_start_workflow), and the stored migration statement in both databases matches the repository file byte-for-byte.
- Despite that identical applied migration statement, the live public.start_production_cycle(uuid,date,integer) function bodies differ.
- Production currently enforces the registered shed capacity, but does not enforce planned_start_date or planned_birds.
- Staging enforces planned_start_date and planned_birds, but does not enforce registered shed capacity.
- The later pending function-hardening migration only changes search_path; it does not reconcile this body difference. Applying the 17 Staging-only migrations will therefore not, by itself, make this function behavior match.

The current Production cycle is CYCLE 1 / 2026, status planned, planned_start_date 2026-12-03, planned_birds 2,500, assigned to SHED-01 with capacity 10,000. This makes the mismatch operationally relevant: Production's current function could accept an actual flock larger than the planned 2,500 (up to shed capacity), while Staging would reject it; Production also does not enforce the planned start-date lower bound that Staging enforces.

The Staging-only journal-posting function difference is expected: migration 20261204180145 adds successful retry behavior after an already-posted journal. The start-production-cycle body difference is not accounted for by that migration or any of the 17 pending migration files.

**Resolution:** the owner confirmed that planned_birds is planning metadata and the current editable shed capacity is the actual flock upper bound. The corrective Staging migration and UI are documented in Section 12. This paragraph records the original audit finding; it is superseded by that implementation update. The actual start-date lower bound remains in force.

## 12. Cycle start capacity rule and Staging shed-capacity editor — 8 December 2026

The owner confirmed that planned flock size is planning metadata, not a hard limit on the actual flock placed at cycle start. The agreed behavior is:

- `planned_birds` remains an editable planning estimate and does not cap cycle activation.
- `actual_initial_birds` is the actual integer entered when starting the cycle.
- The current `sheds.capacity_birds` value is the operational upper bound. After adding batteries or expanding a shed, an authorized operator updates this capacity and can then start a cycle within the revised capacity.
- A start attempt above the currently registered capacity is rejected with an actionable message to update the shed capacity first.
- The existing planned-start-date lower bound, positive actual bird count, role checks, and cycle status checks remain in force.

### Implemented on the integration branch

- Added migration `20261208134550_allow_actual_cycle_count_within_current_shed_capacity.sql`; it replaces the divergent Staging function body with a hardened, SECURITY INVOKER implementation using the restricted `pg_catalog, auth, pg_temp` search path. It checks the current shed capacity and no longer compares actual birds with `planned_birds`.
- Applied this migration to **Staging only**. A fresh read-only catalog check confirms the function now uses the restricted search path, keeps authenticated EXECUTE, denies anon and PUBLIC EXECUTE, and compares the entered actual count against `v_capacity`, not `planned_birds`.
- Added migration `20261208135039_require_registered_shed_capacity_for_cycle_start.sql` and applied it to Staging. A missing, zero, or unset shed capacity now blocks cycle start; the capacity must be a positive registered whole number before birds can be stocked.
- Added a Staging-only cycle-start form that displays planned birds as informational metadata and requires the operator to enter the actual stocking date and actual bird count. It calls the guarded `start_production_cycle` RPC; the database remains authoritative for date, role, status, and capacity checks.
- Added a Staging-only shed-capacity editor to the cloud master-data panel. Only owner, admin, and farm_manager roles can save a positive whole-number capacity. The update is scoped by both shed ID and the signed-in organization ID; the existing RLS update policy remains the database authorization boundary.
- Synchronized the root and `/staging/` app shells; bumped the root PWA cache to `mar3y-erp-v26` and the isolated Staging cache to `mar3y-staging-erp-v3` so installed clients fetch the updated shell without cross-clearing caches.
- Added `tests/cloud-shed-capacity-regression.test.js` and added both migrations to the CI migration-history allowlist and the regression test to the Node test command. Staging now has 28 migration ledger entries; Production remains at 9.

### Acceptance limits / safety

- Staging currently has no persistent farm, shed, or cycle records, so the new capacity editor and cycle-start form cannot yet be exercised against real persisted Staging records. The authenticated Chromium smoke did exercise both modal forms using an in-memory fixture only; no farm, shed, cycle, or business transaction was inserted.
- A rollback-only authenticated Staging SQL boundary test passed using temporary QA farm/shed/cycle rows: planned 2,500 allowed actual 3,000; actual 10,001 was rejected at capacity 10,000; after updating capacity to 12,000, actual 11,000 was accepted; and a shed with NULL capacity was rejected. The transaction was rolled back and a post-check confirmed zero QA farm/shed/cycle rows remain.
- The live function definition and grants were verified after both Staging migrations. Authenticated browser smoke confirmed the owner can sign in, load the workspace, see the empty-state cards, open both modals, and see the actual bird/date fields and planned-count informational text. It intentionally did not submit either write action. Browser acceptance using an approved persistent Staging fixture remains open.
- Production was not changed. Its existing function already checks shed capacity; it remains untouched until the separately approved Production migration rehearsal and cutover.
- This change does not alter the historical planned flock values or actual bird counts on existing cycles.
- The two new modals were explicitly exercised in authenticated Chromium on commit `d59af396655d8585dc64aaee7ce6908bb1be18cc`: Push CI #918 and PR CI #919 both passed, with 96/96 Node tests, 2/2 Chromium tests and 0 skips. The in-memory fixture assertions opened the capacity editor and cycle-start form and checked their inputs and explanatory copy. No REST writes occurred. Workflow artifact upload found no report files, so no browser artifact archive was retained.
- PR #7 remains Draft/Open/Unmerged. Production remains untouched. The Production function still needs the planned-start-date guard reconciled through a separate rehearsed migration; do not assume Staging's current function body has been applied to Production.


## 13. Shed capacity least-privilege correction and exact-head CI — 8 December 2026

A post-implementation privilege review found that authenticated users had table-wide UPDATE on `public.sheds`, even though the new UI only edits capacity. This was broader than the feature requires.

- Added migration `20261208135759_restrict_shed_updates_to_capacity.sql` and applied it to **Staging only**.
- Revoked table-wide UPDATE and other-column UPDATE grants from `authenticated`; granted UPDATE only on `capacity_birds`.
- Preserved the existing `sheds_update_manager` RLS policy, which limits the row by organization and owner/admin/farm_manager role.
- Live privilege verification: table UPDATE=false; capacity_birds UPDATE=true; name UPDATE=false; organization_id UPDATE=false; farm_id UPDATE=false.
- Rollback-only authenticated SQL test passed: owner could update capacity from 10,000 to 12,000, but an attempt to update the shed name failed with insufficient privilege. QA farm/shed rows were rolled back; post-check found zero QA rows.
- Added assertions to `tests/cloud-shed-capacity-regression.test.js` and added the migration to the CI migration allowlist. Staging ledger now has 29 migrations; Production remains at 9.
- No Production data, schema, grants, Auth, or RLS were changed.

### Exact-head CI and privilege validation

Latest code/migration/test head at this audit: `4a053f9b96954849435290e4df8b2b4817c85737`.

Both exact-head workflows passed:
- Push CI #938: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48076168319
- PR CI #939: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48076175667
- 29/29 Staging migration files tracked.
- 96/96 Node/Supabase/migration tests passed; zero failures or skips.
- 2/2 Chromium Staging browser smoke tests passed; zero skips.
- JavaScript/Auth safeguards passed.
- The authenticated browser journey exercised the new capacity and cycle-start modals using in-memory fixtures and asserted no Supabase REST writes or page errors.
- Workflow artifact upload found no `test-results/` or `playwright-report/` files, so no browser artifact archive was retained.

A separate rollback-only authenticated Staging SQL test verified that the owner can update `capacity_birds` but cannot update the shed name. The transaction was rolled back and post-check confirmed zero QA farm/shed rows. Live privilege probes confirm table UPDATE=false, capacity_birds UPDATE=true, name UPDATE=false, and organization_id UPDATE=false.

Browser E2E still has no persistent farm/shed/cycle fixture; the authenticated rollback-only SQL boundary and privilege tests are separate from acceptance using persistent company test data. Production remains unchanged.


## 14. Capacity-save path correction, least-privilege grants, and latest CI — 8 December 2026

### Save/refresh correctness

A source review found that the new shed-capacity and cycle-start save callbacks called `CloudPurchasesUI.invalidate()`, but the method did not exist. The database action could succeed before the missing method caused the UI to report a misleading failure and skip refresh.

- Added `CloudPurchasesUI.invalidate()` to clear the loaded flag, cached workspace, invoice list, and previous error.
- Synchronized the corrected root shell to `/staging/index.html`.
- Extended the authenticated Staging Chromium smoke to exercise both modal save callbacks with mocked AuthService methods and in-memory fixtures. It asserts the capacity call receives the shed ID and 12,000, the cycle-start call receives the cycle ID/date/actual count 3,000, and each successful callback invalidates and triggers a refresh.
- The browser test confirms no Supabase REST write requests were issued. It tests the UI callback contract and refresh behavior, not an actual persisted shed/cycle write.

### Shed UPDATE privilege hardening

- Applied Staging migration `20261208135759_restrict_shed_updates_to_capacity.sql` (the filename now matches the actual Staging migration ledger version).
- Authenticated users retain column-level UPDATE on `sheds.capacity_birds` only; table-wide UPDATE and updates to shed name, organization, farm, ID, code, active flag, and creation timestamp are denied.
- The existing `sheds_update_manager` RLS policy still limits the row to the current organization and owner/admin/farm_manager roles.
- Live privilege verification returned: table UPDATE=false, capacity_birds UPDATE=true, name UPDATE=false, organization_id UPDATE=false, farm_id UPDATE=false.
- A rollback-only authenticated SQL test passed: an owner could update capacity from 10,000 to 12,000 but could not rename the shed. Temporary QA rows were rolled back.
- Staging now has 29 migration ledger entries; Production remains at 9.

### Exact-head validation

Integration head `4a053f9b96954849435290e4df8b2b4817c85737` passed both exact-head workflows:

- Push CI #938: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48076168319
- PR CI #939: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48076175667
- Both passed 96/96 Node tests (0 failures), 2/2 Chromium smoke tests, JavaScript/Auth safeguards, and all 29 migration-file tracking checks.
- Browser smoke includes the authenticated owner workspace, both new modal render paths, and mocked save/refresh callback checks.
- Artifact upload found no report files, so no browser trace archive was retained.

Production schema, data, grants, Auth, and RLS remain unchanged. PR #7 remains Draft/Open/Unmerged. Persistent Staging UI acceptance with real farm/shed/cycle records remains open; the browser save callbacks are mocked and the SQL tests are rollback-only.


## 15. Farm-manager access to Staging cycle operations and exact-head validation — 8 December 2026

The new shed-capacity and cycle-start controls were initially placed in the Staging Cloud Purchases view. A role audit showed that `farm_manager` is permitted by the database RPC/RLS but did not have the Purchases section in its navigation. Simply allowing farm managers into the finance view would expose an unnecessarily broad screen.

Corrected behavior:

- In Staging only, the normalized supervisor role receives navigation access to the existing Staging workspace entry; its label becomes **إدارة الدورات السحابية** for database role `farm_manager`.
- The Cloud workspace loader skips the purchase-invoice query for non-finance users.
- The non-finance rendering branch exposes only shed capacity and cloud cycle operations; it does not render invoice totals, supplier outstanding balances, or the purchase-invoice ledger.
- Finance roles retain the existing Cloud Purchases view.
- The existing database function and RLS remain authoritative: only owner/admin/farm_manager can update capacity or start a cycle; finance roles are not implicitly granted operational capacity changes.
- Browser smoke now creates a synthetic farm-manager identity through `AuthService._userFromMembership`, verifies the real role-to-section mapping and navigation label, checks that cycle start and shed capacity controls are available, and confirms financial invoice content is hidden. No Auth or Supabase writes are made by this browser test.

### Exact-head validation

Integration head `cec36045a0945c0d8774a025f690f706b36bd2f5` passed:
- Push CI #966: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48077436194
- PR CI #967: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48077451998
- 96/96 Node/Supabase/migration tests passed, zero failures and zero skips.
- 2/2 Chromium Staging browser tests passed, zero skips.
- JavaScript/Auth safeguards passed and all 29 tracked Staging migrations were present.
- Browser journey remained read-only: zero Supabase REST write requests and no page errors. The new farm-manager view used in-memory fixtures and did not create persistent farm/shed/cycle records.

The earlier Push/PR CI #954/#955 on the preceding head failed only at the first farm-manager navigation assertion. The test fixture was corrected to use the real `_userFromMembership` role-mapping path; exact-head runs #966/#967 then passed.

Production remains unchanged. Staging retains 29 migration entries; Production retains 9. PR #7 remains Draft/Open/Unmerged. Persistent Staging acceptance with real farm/shed/cycle data, Production migration rehearsal, verified restorable backup, and formal release approval remain open.


## 16. Follow-up: active navigation override and browser-fixture correction — 8 December 2026

The database role `farm_manager` is presented in the legacy UI as `supervisor`. The Staging-only purchases navigation entry now appears to this role as **إدارة الدورات السحابية**. The role can see the operational shed-capacity and planned/active cycle workspace without receiving the finance-only purchase-invoice list. Production navigation remains unchanged.

A Chromium regression initially failed because the app has a later active `App.renderNav` override that superseded the earlier object method; the first edit had updated only the inactive definition. The active override was corrected and the root app shell was synchronized to `/staging/index.html`.

The browser test was strengthened to use `AuthService._userFromMembership(... role: "farm_manager")` rather than manually mocking the permission object. It verifies the real role mapping, Staging-only navigation visibility/label, cycle and shed workspace access, and absence of finance invoice totals.

### Exact-head validation

Latest test head: `cec36045a0945c0d8774a025f690f706b36bd2f5`.

- Push CI #966: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48077436194 — passed.
- PR CI #967: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48077451998 — passed.
- Both: 96/96 Node tests, 0 failures or skips; 2/2 Chromium browser tests; all 29 Staging migration files tracked; JavaScript/Auth safeguards passed.
- The browser test confirms farm-manager role mapping and navigation, operational workspace rendering, no finance invoice totals, and zero Supabase REST writes.
- Artifact upload found no report files, so no trace archive was retained.

The earlier failed browser runs #954/#955 correctly exposed the duplicate-renderNav issue; the active override was fixed in commit `4c97761d5ef28b0bac5e7b230ea0b47fa93a6509`. Corrected exact-head Push/PR runs #959/#961 then passed, followed by the stronger role-mapping regression on #966/#967.

Production remains unchanged. PR #7 remains Draft/Open/Unmerged. Persistent Staging farm/shed/cycle records and actual authenticated write acceptance remain separate open gates.


## 17. Fresh Production versus Staging cycle-start and shed-grant comparison — 8 December 2026

A fresh read-only comparison confirms the Production drift remains present and has not been changed:

| Behavior / privilege | Production | Staging |
|---|---|---|
| Function search_path | `public, private` | `pg_catalog, auth, pg_temp` |
| Enforce actual date >= planned_start_date | No | Yes |
| Require positive registered shed capacity | No; NULL capacity bypasses the limit | Yes |
| Reject actual birds above current capacity | Yes, when capacity is non-NULL | Yes |
| Authenticated EXECUTE on start RPC | Yes | Yes |
| anon / PUBLIC EXECUTE | No / No | No / No |
| Authenticated table-wide UPDATE on sheds | Yes | No |
| Authenticated UPDATE on capacity_birds | Yes | Yes |
| Authenticated UPDATE on shed name / organization_id | Yes | No |

Production's existing data is not empty. The current cycle remains `CYCLE 1 / 2026`, status `planned`, planned date `2026-12-03`, planned birds 2,500, actual birds not yet recorded. Its assigned shed `SHED-01` currently has capacity 10,000. This data is compatible with the Staging positive-capacity requirement, but no Production cycle start was attempted.

### Production release implications

- The current Production function still permits an actual stocking date earlier than the planned date and permits a cycle with NULL shed capacity to start without an upper bound. Its body also retains the older `public, private` search_path.
- Production still grants authenticated users table-wide UPDATE on sheds, unlike Staging's capacity-only column grant.
- The corrective Staging migrations already in the repository address these function and privilege differences, but they have **not** been applied to Production.
- Production has 9 migration ledger entries; Staging has 29. The 20 Staging-only migrations require ordered dependency review, a verified restorable Production backup, Production-like rehearsal, authenticated role-matrix tests, and explicit release/cutover approval.
- Do not run `supabase db push`, do not apply individual migrations to Production opportunistically, and do not update Production function bodies or grants directly.

No Production schema, data, function, grant, RLS, Auth, or setting was modified during this audit.

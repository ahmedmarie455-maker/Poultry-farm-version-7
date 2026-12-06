# Mar3y ERP — Safe release integration plan

**Repository:** `ahmedmarie455-maker/Poultry-farm-version-7`  
**Candidate branch:** `release/final-integration`  
**Status:** Review / Draft only — do not merge to `main` or deploy Production yet.

## 1. Current branch topology

The work is not a simple linear chain of feature branches. Comparisons against the current `main` show:

| Branch | Relationship to main | Role |
|---|---:|---|
| `main` | Current deployed baseline | Keep unchanged until final cutover |
| `feature/supabase-auth-integration` | 161 commits ahead, 9 behind | Supabase Auth, membership/RBAC, foundations and migrations |
| `feature/purchases-cloud-ui` | 185 commits ahead, 9 behind | Supabase cloud purchase workflows and UI |
| `test/staging-browser-smoke` | 190 commits ahead, 9 behind | Browser tests and staging integration |
| `feature/local-first-drive-backup` | 5 commits ahead, 6 behind | Earlier standalone Drive backup implementation |
| `release/final-integration` | Diverged from `main` (9 main-only commits) | Current integrated Release Candidate |

The common ancestor of `main` and the Release Candidate is `c5279fe283f52e27432204ccb128593db8488f49`. The nine commits that are on `main` after that ancestor add only `preview/` and `staging/` copies/assets; they do not change the root application files in that comparison. They still need an explicit Pages-path review before cutover, because those directories may expose extra public paths if the Pages site is published from the repository root.

PR #5 currently targets `test/staging-browser-smoke` and remains Draft. Do not change its base or merge it until the release gates below are met. The feature branches and PRs remain available as an audit trail.

## 2. Integration decisions

1. Use `release/final-integration` as the single Release Candidate. The cloud purchase code and staging UI are already present here; use the current browser-tested integration rather than merging PR #2 or PR #1 into `main` independently.
2. Do **not** merge PR #4 wholesale. It is based on an older application tree. Only carry forward the reviewed backup transport and local-first logic into the candidate, preserving the newer Auth, purchasing, and accounting work.
3. Keep all current Supabase migrations in this branch. Staging has 25 applied migrations and the Release Candidate now tracks 25 files. Migration `20261206092522_revoke_unused_create_organization_rpc.sql` was already applied in Staging and was added to GitHub to restore repository/history parity; it must not be replayed against Staging.
4. Do not fast-forward or force-update `main`. The histories have diverged. After all acceptance gates pass, prepare a normal merge from the Release Candidate into `main`, preserving the nine main-only preview/staging commits for an explicit review. Decide whether the duplicate preview/staging directories should be removed from the production tree only after confirming GitHub Pages' configured publishing source and any existing public URLs.
5. Keep GitHub Pages and Supabase Production unchanged until a separate deployment/cutover review passes. No branch deletion, database reset, or production setting change is part of this plan.

## 3. Database and Auth cutover

- Staging currently has 25 migrations; Production currently has 9. The Release Candidate contains the 25-file Staging history. Production therefore needs a reviewed migration plan for the additional schema/security changes before the candidate can use those cloud features there.

- **Production feature activation gate:** the application currently hard-stops the Cloud Purchases transaction/master-data write paths unless `?backend=staging` is selected. The production-default Purchases route therefore remains local. After the approved Production migrations are applied and verified, deliberately change the application guard/configuration to enable the cloud workspace on Production, then rerun role, tenant-isolation, invoice, retry and browser tests. Applying migrations alone will not enable Production cloud purchases.
- Before Production migrations, take and verify a database backup, reconcile the remote migration ledger with the checked-in files, inspect every migration in order, and rehearse the exact plan against Staging. Do not blindly run `supabase db push`.
- Confirm the Production Auth email/password configuration, redirect allow-list, recovery template and password-reset callback with a real reset email. Verify both the base URL and backend selector are preserved through the callback.
- Enable Leaked Password Protection after confirming project plan availability and reviewing the operational impact. Staging's Security Advisor still reports this setting disabled.
- Preserve organization membership and role-based access. The two remaining authenticated-callable SECURITY DEFINER purchase/mapping RPCs must retain their current `auth.uid()` and organization-role checks. Keep organization creation and internal journal post/reversal RPCs unavailable to browser users.

## 4. Functional acceptance gates

### Purchases
- Populate Staging with the company's approved supplier, partner, warehouse, item and inventory-account mapping records.
- Run a browser-created multi-line purchase invoice using company-approved values.
- Verify one invoice, one set of stock movements, balanced accounting lines, one audit trail, same-key retry idempotence, and rejection of a changed payload.
- Keep unsupported cash/bank settlements and purchase returns out of scope until their accounting/payment workflows are implemented.

### Google Drive
- Keep using the existing working Apps Script deployment, its current Web App URL and its current token. No code edit, new deployment, URL change, or token rotation is required for this Release Candidate.
- Run the ERP's Test connection against the existing authenticated `ping` contract, create a small test backup, restore on a second browser/device, and verify the current stale-version conflict and retry behavior.
- Do not paste the existing token into chat or commit it to source control.
- Verify that passwords, hashes, salts, manager PIN, Drive URL, and backup token are excluded from uploaded JSON and that restore preserves device-local credentials/settings.

### Accounting
- Approve the shared-overhead allocation, production WIP/COGS, mortality and loss-distribution policies.
- Keep management compensation separate from residual capital-based profit allocation.
- Treat the cycle-close allocation as a pending review snapshot only. Do not authorize a partner payable or cash payment until an approval, correction/reversal, posting and settlement process exists.

### Identity and devices
- Validate the original Mar3y logo on the actual installed Android/iOS PWA after cache refresh, not just the source asset references.
- Verify the official application root URL and prevent accidental reliance on the old `preview/` or `staging/` copies.

## 5. Final cutover sequence

1. Close the Staging Auth, live Drive, real purchase-entry and accounting-policy gates.
2. Review and rehearse the Production migration sequence; take a verified backup and execute only after an explicit release approval.
3. Test the Release Candidate against Production in a controlled pre-cutover window without deleting or overwriting business data.
4. Review the nine main-only commits and the Pages publishing source; settle the root-app URL and any duplicate preview/staging paths.
5. Merge `release/final-integration` into `main` using a normal, reviewable merge. Keep the original branches as archived development history.
6. Confirm GitHub Pages serves the single official root application, verify login, password reset, and the supported workflows, then announce the one official URL.

Until these steps are complete, keep PR #5 Draft and keep the existing Production app/database intact.


## Verification snapshot — 2026-12-06

- Release Candidate head: `c26068a0c1702034ce673bc023372418949e827a`.
- GitHub Actions PR run **#411** passed on that exact head: all **25** Staging migration files are tracked, **47/47** Node tests passed (0 failed, 0 skipped), and both Chromium Staging browser tests passed (**2/2**).
- The authenticated browser test signs into Staging, opens the Purchases screen, and loads the cloud workspace read-only. It does not post an invoice.
- The Staging Purchases route is connected to the Cloud Purchases workspace and its invoice form calls the authenticated Supabase purchase transaction. A browser-created invoice acceptance test remains pending until company-approved suppliers, partners, warehouses, inventory items and inventory-account mappings are available in Staging.
- The existing Google Apps Script deployment remains unchanged. The ERP's Test connection uses its existing authenticated `ping` contract; live upload, second-device restore and stale-revision conflict acceptance remain pending.
- Supabase Staging has 25 applied migration records; Production remains at 9. No Production migration, Auth setting, Pages change, merge to `main`, or branch deletion was performed.
- The Release Candidate is **280 commits ahead and 9 commits behind** `main` from their common ancestor. The nine main-only commits still need Pages publishing-path review before the final merge. PR #5 remains Draft and targets `test/staging-browser-smoke`; it is not the final merge into `main`.
- Cycle close currently saves a locked, pending allocation snapshot. It is not a partner-distribution approval, GL posting, payable or payment workflow. The calculation basis and overhead/COGS/mortality/loss policies still require accounting sign-off.

## Verification snapshot — 2026-12-06 (latest)

- Release Candidate head: `0a101af654afb5487537cab6f6041207dfa67267`.
- GitHub Actions **#442 (push)** and **#443 (pull request)** both completed successfully on this exact head.
- Static validation parsed all inline application scripts and checked the auth/integration safeguards.
- All **25** Staging migration files were present in the repository.
- **47/47** Node unit/regression tests passed; 0 failures and 0 skipped.
- Chromium Staging browser smoke passed **2/2**. The authenticated journey signed into Staging, opened the Cloud Purchases workspace and performed no REST writes.
- The browser test now asserts **11 internal finance QA scenarios**, including the new linked-OPEX regression: an OPEX expense assigned to a cycle is included in that cycle's direct cost, reduces its net profit, and is retained in the pending close snapshot.
- The complementary scenarios continue to verify that pre-opening OPEX and equipment CAPEX can remain unlinked to the first cycle; unallocated operating overhead during a cycle blocks close; and cycle close is not treated as a partner payment.
- The Release Candidate compares to `main` as **297 commits ahead and 9 behind**, from common ancestor `c5279fe283f52e27432204ccb128593db8488f49`. `main` remains at `1106dc7a351c476481964ef116d660615eb5e302`.
- PR #5 remains Draft and targets `test/staging-browser-smoke`. No merge, Pages update, Production migration, Production Auth change, or Apps Script deployment change was performed.
- The remaining gates are unchanged: live Drive upload/second-device restore/stale-revision acceptance; live Staging recovery-email test; real company-data purchase-entry acceptance; manual leaked-password protection review; accounting policy sign-off and separate allocation approval/correction/reversal/payment workflow; and reviewed Production/Pages cutover.

These CI checks validate source code, isolated finance QA scenarios and a read-only authenticated Staging browser journey. They do not claim live Drive, email delivery, company invoice entry, device icon acceptance or Production readiness.

## Documentation-only follow-up verification — 2026-12-06

The three release documentation updates were committed after the application/test head `0a101af654afb5487537cab6f6041207dfa67267`. They changed only these files: `docs/release-integration-plan.md`, `docs/staging-browser-smoke-test.md`, and `docs/production-database-readiness-review.md`. The current branch head is `72413b8d78ede6f2f4d799f8ee45fdd0a1783240`.

GitHub Actions **#448 (push)** and **#449 (pull request)** both passed on the current documentation head. The same checks were rerun successfully: 25 migration files tracked, 47/47 Node tests passed (0 failed, 0 skipped), and 2/2 Chromium Staging browser tests passed. No application source, migration, Production data/settings, Pages configuration, or Apps Script deployment changed in these three documentation-only commits.

The current branch comparison is **300 commits ahead and 9 behind** `main`, from common ancestor `c5279fe283f52e27432204ccb128593db8488f49`. `main` remains at `1106dc7a351c476481964ef116d660615eb5e302`. PR #5 remains Draft.

## Security-defaults and database comparison — 6 December 2026

A direct read-only catalog check of the two connected Supabase projects identified and closed a Staging default-privilege gap.

- Staging applied migration `20261206113300_harden_public_function_default_privileges.sql` (migration name: `harden_public_function_default_privileges`). It revokes global default EXECUTE on future functions from `PUBLIC`, and removes schema-specific default EXECUTE for `anon` and `authenticated` in `public`. It does not rewrite existing function ACLs.
- A temporary function created and tested inside a transaction, then rolled back, confirmed the new Staging defaults: `anon=false`, `authenticated=false`, `PUBLIC=false`, `service_role=true`.
- Existing Staging API grants remained correct after applying the migration: `create_purchase_invoice(jsonb)` and `set_inventory_item_account_mapping(uuid,uuid,text)` remain executable by `authenticated` but not `anon`; direct execution of `create_organization`, `post_journal_entry`, and `reverse_journal_entry` remains revoked from browser roles.
- Staging now has **26 applied migrations**, all 26 files are tracked, and all 21 public tables have RLS. The current catalog check shows zero table grants to `anon` and zero `TRUNCATE`, `TRIGGER`, or `REFERENCES` grants to `authenticated`.
- Production remains at **9 migrations** and was not changed. Its 19 public tables all have RLS and `anon` has no `SELECT`, `INSERT`, `UPDATE`, or `DELETE` table privileges and no anon/PUBLIC RLS policies. However, Production still has non-CRUD `TRUNCATE`, `TRIGGER`, and `REFERENCES` grants to `anon` on 10 tables and to `authenticated` on all 19 tables. A temporary function probe also confirmed that new functions created by `postgres` in Production still inherit EXECUTE for `PUBLIC`, `anon`, and `authenticated`. These are excess/latent privileges, not evidence of current anonymous table-read access; they must be included in the reviewed Production hardening plan.
- Production now has **17** migration records to reconcile/review against the 26-migration Staging candidate. Take and verify a backup, reconcile the remote ledger, review and rehearse the migrations in order, and obtain explicit cutover approval. No Production SQL, Auth, or business data was changed.

GitHub Actions **#465 (push)** and **#466 (pull request)** passed on application/security head `85c100d6bdb24d2d262e757986613082fedf408a`: all **26** migration files tracked, **48/48** Node tests passed (0 failures, 0 skipped), and Chromium Staging smoke passed **2/2**. The authenticated browser test also checked all **11** internal finance QA scenarios. This was code validation and read-only browser testing; it did not create a purchase invoice or run live Drive/password-recovery flows.

## Verified release baseline — 6 December 2026

- Verified branch: `release/final-integration`; branch head: `a3d63c1a75930ff83d793c47734d27c57355f25d`.
- PR #5 remains open and Draft, targeting `test/staging-browser-smoke`; it is not the final merge to `main`.
- Latest workflow runs on this exact head: push **#467** and pull request **#468**; both completed successfully.
- Current workflow assertions: all **26** tracked Staging migration files; **48/48** Node unit/regression tests (0 failures, 0 skipped); **2/2** Chromium Staging browser tests; **11** internal finance QA scenarios in the authenticated browser journey.
- The authenticated browser journey signs into Staging and loads Cloud Purchases without REST write requests. It is not a real invoice-entry test.
- Staging is reported at **26 applied migrations**. Production is unchanged at **9 applied migrations**; **17** migration records remain to reconcile and review before any Production cutover.
- Staging security verification: all 21 public tables have RLS; zero table privileges to `anon`; zero `TRUNCATE`, `TRIGGER`, or `REFERENCES` table privileges to `authenticated`; future function EXECUTE defaults are restricted for `PUBLIC`, `anon`, and `authenticated` under the tested Staging migration role.
- Production remains unchanged. Its non-CRUD table grants and function default EXECUTE exposure remain in the reviewed cutover hardening scope.
- Existing Apps Script deployment, URL, and token are unchanged. Live Drive upload, second-device restore and stale-version conflict still require owner-side acceptance.
- Live Staging password recovery, Auth redirect/template review, manual Leaked Password Protection review, real company-data multi-line invoice acceptance, accounting policy sign-off, and the separate distribution approval/correction/reversal/payment workflow remain open.
- Partner allocation snapshots remain pending calculations only; they are not approvals, payables, postings or payments. Loss allocation has not been defined.
- The nine `main`-only commits and GitHub Pages publishing source still require review. `main` remains unchanged at `1106dc7a351c476481964ef116d660615eb5e302`.

This baseline supersedes older verification snapshots in this document. Earlier entries are retained as history, not as current status. Passing CI does not establish live Drive/email acceptance, real purchase acceptance, device acceptance or Production readiness.

## Finance regression follow-up — 6 December 2026

A targeted cycle-close review found that unlinked daily-labor records were not included in the unallocated operating-cost blocker, although they are included in whole-farm labor reporting. The close guard now treats unlinked daily labor dated within a cycle's operating period as unallocated overhead, alongside general OPEX, and prevents the cycle snapshot until the labor is assigned. Pre-opening labor dated before the cycle remains company-level and does not block that cycle.

Added internal finance QA scenario: `العمالة العامة غير المرتبطة بدورة تمنع إغلاقها حتى التخصيص`. The authenticated Staging browser test now checks **12** internal finance QA scenarios instead of 11. Application fix commit: `43b202259b2c6d64fc2a643e1f0b12cfa249e56b`; browser assertion commit: `1dfbb0fa310443dcac17535d635004ea01240724`. Fresh CI is running on the updated branch; results will be recorded only after completion.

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


## Latest cycle-close date-scope correction — 6 December 2026

A further review found that an active cycle with a planned future end date could incorrectly treat unlinked general OPEX or daily labor dated after the actual close date as an unresolved cost for that cycle. The close preview and immutable close snapshot now pass the effective close date into cycle metrics, so only unallocated operating costs dated through the effective close date block the close. Normal cycle metrics retain their planned-end-date behavior outside the close workflow. Linked transactions dated after the effective close date remain blocked by the existing date-scope guard.

Added regression: `V7.2 QA: التكاليف العامة المستقبلية لا تعطل إغلاق الدورة قبل تاريخها`. The Staging browser test now requires all **13** selected internal finance QA scenarios to be present and passing.

- Application fix: `aac8f3a48eaac526dfed29f4f411e2f500f5f2ae`.
- Browser assertion: `1aefa2c5ff48983fcef764437360788d7bb2ed08`.
- GitHub Actions push run **#492** and pull-request run **#493** both passed on the exact application/test head `1aefa2c5ff48983fcef764437360788d7bb2ed08`.
- Migration completeness, inline JavaScript/auth safeguards, Node/Supabase/migration-planner tests and Chromium Staging browser smoke all passed.
- The authenticated browser test remains read-only; no company records, Production data/settings, Pages configuration or Apps Script deployment were changed.

PR #5 remains Draft and open. These CI results do not replace live Drive restore/conflict, password recovery, real company-data purchase acceptance, device PWA checks, accounting-policy sign-off or Production cutover approval.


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


## Inventory valuation and cost-flow review — 6 December 2026

Read-only review of the current cost path confirms:
- Purchase invoices create stock inflows at the invoice line unit price; purchase payments affect cash and supplier balances, not cycle OPEX a second time.
- Daily feed consumption creates one linked stock outflow when a feed item is selected. The cycle feed cost is recorded from the same warehouse MWAC cost basis; editing a daily log replaces its linked outflow.
- Where feed is not deducted from inventory, a positive manual daily feed cost is now mandatory.
- The feed selector no longer offers unrelated inventory items.

Important limitation retained intentionally: the current management income statement and cycle result expense chick cost and consumed feed as operational costs; they do **not** yet calculate a full closing WIP/biological inventory valuation or formal sales COGS reconciliation. Therefore the figures remain management estimates, not final accrual accounts. Do not silently treat inventory purchases as OPEX or claim COGS is fully implemented. The outstanding feed/chick/WIP valuation, mortality, shared-overhead and depreciation policies still require accounting sign-off before Production use.


## Sales and purchase settlement integrity — 6 December 2026

A review of local invoice settlement found two related integrity defects: both purchase and sales invoice services silently capped an entered payment at the invoice total, discarding any excess from the cash/bank movement; and changing invoice quantity/weight or price reset the partial payment field to the new full invoice total.

Corrections on the Release Candidate:
- Sales and purchase invoice services now reject a payment greater than the rounded invoice total before persisting the invoice, inventory movement, or cash/bank movement. Any genuine customer advance or supplier advance must be recorded as a separate party payment so it remains visible in the party balance.
- Editing the invoice total no longer overwrites an existing or manually entered partial settlement. For a new invoice, the default payment follows the total only until the user edits the payment field.
- Added internal QA coverage for rejected overpayments (no invoice, inventory or cash mutation), valid exact settlement, and preserving partial settlement while recalculating both invoice forms.
- The authenticated Staging browser smoke now requires **16** selected internal finance QA scenarios to pass.

Application changes: `3cc707dc061dc14544be1d46145fac27427787a1`, `fb348a84f96ae75e8214362fd56e6a1e5b139085`, `b002859459c989ea50fc935f203bcd7294f9061a`, `335937a5851788746b35784a5ed52af19f045c57`, and `eed02e249648d83a5224fb0ccaa812b2466b9b53`.

Validation on exact code/test head `eed02e249648d83a5224fb0ccaa812b2466b9b53`:
- GitHub Actions push **#522** and pull-request **#523** both passed.
- Inline JavaScript/auth safeguards and migration completeness passed.
- All **48/48** Node/Supabase/migration-planner tests passed.
- Chromium Staging smoke passed **2/2**; the authenticated, read-only journey required all 16 selected finance QA scenarios to pass and asserted no REST write requests.

The first browser run exposed a missing helper in the newly added QA assertion code; that test-only defect was corrected before the successful #522/#523 runs. The failed intermediate runs are not treated as validation. No Production, Pages, or Apps Script changes occurred. PR #5 remains Draft and unmerged.


## Inventory shortage protection and closed-cycle sales integrity — 6 December 2026

Read-only review found two mutation paths that could invalidate prior operational records:
- Deleting or reducing a purchase invoice after its stock had already been consumed could leave a warehouse balance negative. The inventory engine now compares the stock state before and after a purchase edit/deletion and rejects a mutation that creates a new negative-stock event or worsens an existing negative balance. The transaction rollback preserves the invoice and linked stock/cash records on rejection. A safe reduction that leaves sufficient stock remains allowed.
- Editing a sale invoice could move it from a closed/locked production cycle to an open cycle (or remove its cycle link), because the service checked only the destination cycle. Sale edits now also check the original linked cycle and reject edits/reassignment when that original cycle is closed or locked.

New QA scenarios cover purchase deletion and quantity reduction after feed consumption, safe purchase reduction, and attempted reassignment of a sale from a closed cycle. The authenticated Staging browser smoke now requires **18** selected internal finance QA scenarios to pass.

Application changes: `72c91724d4196ca958533e3955cc1e72b6f682e9` and `d936b85f792fc96c386b018d37b0f5f870f55944`; browser assertion: `574b73e7d8abdab1621db71e2d9692c24850d9fc`.

Validation on exact code/test head `574b73e7d8abdab1621db71e2d9692c24850d9fc`:
- GitHub Actions push **#532** and pull-request **#533** both passed.
- Inline JavaScript/auth safeguards and migration completeness passed.
- All **48/48** Node/Supabase/migration-planner tests passed.
- Chromium Staging smoke passed **2/2**; the authenticated, read-only Staging journey asserted all 18 selected finance QA scenarios passed and no REST write requests occurred.

No Production, Pages, or Apps Script changes occurred. PR #5 remains Draft and unmerged. Inventory WIP/COGS valuation and accounting-policy sign-off remain separate release gates.

## Customer and supplier ledger integrity follow-up — 6 December 2026

A further review found that the customer/supplier directory's delete action removed the party master record without checking for an opening balance, linked sales/purchase invoices, or independent receipts/payments. That could orphan historical records and remove their balances from party-level aggregation.

- Party deletion now runs through the atomic transaction service and is rejected when an opening balance or any linked invoice/payment exists. Empty party records with no financial history can still be deleted.
- The party statement already uses a chronological row builder; its existing regression covers opening advances, chronological order and reconciliation to the customer/supplier balance calculation.
- Added a regression covering protected supplier/customer history, non-zero opening balances, and deletion of a truly empty party.
- A separate review found that the shared payment-method selector allowed customer receipts to be marked as "direct partner funding". That path would create partner capital while reducing customer receivables without a cash/bank receipt, which is not a valid supported customer-receipt flow. Customer receipt options now exclude partner-direct funding, and the transaction service rejects it even if called outside the UI.
- Added a regression proving the unsupported method is rejected without creating a party payment, partner-capital movement, treasury movement, or bank movement.
- The authenticated Staging browser smoke now requires **23** selected finance QA scenarios. This is a test expectation; validation must be recorded only after the latest CI runs complete.

These safeguards do not add payment allocation to individual invoices, edit/delete workflows for posted party payments, or a formal double-entry subledger. Customer receipts and supplier payments remain party-level ledger movements, and current reports remain management summaries rather than a complete accrual ledger.

## Same-day inventory chronology and MWAC — 6 December 2026

A further inventory review found that the MWAC event sorter already accepted timestamps, but purchase receipts, daily feed issues, manual stock adjustments and batch receipts were not consistently recording them. Same-day events could therefore fall back to the direction-based tie-break (inbound before outbound), which can distort weighted-average issue cost when the actual recorded order was the reverse.

- New stock movements now store a timestamp for same-day ordering. Transfers already store one shared timestamp for their paired source/destination movements.
- Editing a purchase or daily log preserves the prior movement timestamp when its transaction date is unchanged; changing the date assigns a new timestamp.
- Added a regression that records feed consumption before a same-day purchase receipt and verifies MWAC values the issue at the earlier average cost.
- The authenticated Staging browser smoke now requires **31** selected finance QA scenarios, including party-ledger chronology, customer/supplier deletion protection, same-day MWAC order, sales/purchase edit-delete cash effects, and cash/bank routing.

Legacy stock movements without timestamps remain date-only. Their true intra-day order cannot be reconstructed from existing data, so the engine retains its deterministic legacy tie-break rather than fabricating historical times. This is a known historical-data limitation, not a claim that every old movement has been chronologically repaired.

## Validation after ledger and inventory safeguards — 6 December 2026

Exact application commit: `38fe84f1ae3006933e36408ca5475222adfdc635`. Exact Staging browser assertion commit: `2008caab30d7e9a8463f7564b789d763768d5287`.

- GitHub Actions PR run **#569** passed on the merge result containing the exact application commit above and the 24-scenario browser assertion.
- Inline JavaScript/auth safeguard validation passed.
- The full Node/Supabase/migration-planner test step passed (**48/48**, zero failures and zero skipped).
- Chromium Staging browser smoke passed **2/2**. The authenticated, read-only journey required all **24** selected finance QA scenarios to pass and retained its zero-REST-write assertion.
- The first same-day MWAC browser run exposed a same-millisecond timestamp tie in the test sequence. A monotonic stock-movement timestamp helper corrected the ordering; the exact PR run #569 then passed.
- The PR browser test does not create company financial records. No Production Supabase, Pages, or Apps Script changes were made.

This is code/CI validation, not live company-data acceptance. Legacy date-only stock movements still have no recoverable intra-day sequence. Drive restore/conflict, live password recovery, real company-data purchase acceptance, mobile PWA acceptance, manual Leaked Password Protection review, accounting-policy sign-off, and Production rehearsal remain open release gates.


## Expanded finance acceptance coverage — 6 December 2026

The browser assertion set was expanded from 24 to **31** selected internal finance QA scenarios. In addition to the cycle-close and overhead controls, the authenticated Staging journey now requires passing checks for:

- Customer and supplier statement chronology, opening advances, and balance reconciliation.
- Preventing deletion of parties with opening balances, invoices, or payment history.
- Same-day MWAC ordering using monotonic timestamps for new stock movements, without inventing timestamps for legacy movements.
- Rejecting customer receipts misclassified as partner-funded capital while preserving direct partner payment of supplier invoices as a capital contribution.
- Rejecting missing/invalid parties and negative purchase settlement values without orphaned cash, bank, stock, or party-ledger effects.
- Purchase and sales invoice edits/deletions replacing or reversing linked stock and cash effects without duplication.
- Correct bank routing and rejection of cash/bank movements without a valid destination account.

### Exact CI validation for the 31-scenario set

Validated branch head: `e3639443e624fb333ad1e7e2cf20d08d7db57a71`.

- GitHub Actions push run **47662824629**: passed.
- GitHub Actions pull-request run **47662829566**: passed.
- All **26** tracked Staging Supabase migrations were present.
- Node/Supabase/migration-planner tests: **48/48 passed**, zero failures and zero skipped.
- Chromium Staging browser smoke: **2/2 passed**. The authenticated journey required all **31** selected finance QA scenarios to pass.
- The authenticated Staging journey remained read-only and asserted zero Supabase REST write requests.
- The application commit containing the customer-receipt guard and monotonic inventory timestamp correction is `38fe84f1ae3006933e36408ca5475222adfdc635`; the expanded browser assertion is `84b6cbe96d625a48d55f2e34cb78c32e51ce34e9`.

This validates code and the read-only Staging browser journey only. It does not replace live company-data acceptance, Drive restore/conflict testing, password-recovery testing, mobile PWA acceptance, accounting-policy sign-off, or Production rehearsal.

## Follow-up: unassigned balances and transaction-date integrity — 6 December 2026

The existing QA suite deliberately creates cash/general purchases without a supplier and cash-trader sales without a customer, including outstanding balances. Requiring every invoice to have a named party would break this supported workflow. The release correction therefore preserves unassigned invoices and makes their balances visible instead of rejecting them.

- Balance Sheet now separates registered-party receivables/payables from **unassigned receivables/payables**, includes both in total assets/liabilities, and carries them into the balance-sheet variance calculation.
- The Financial Control Center shows unassigned totals and a warning in the receivables/payables views so they are not silently omitted from reconciliation.
- A regression constructs an unassigned purchase, sale, stock receipt and partial cash settlements, then verifies the balance sheet reconciles at EGP 1,100 on both sides.
- Supplied customer/supplier IDs are still validated against the master records; invalid IDs are rejected. Blank IDs remain supported for cash/general invoices.
- Posted financial and stock movements now reject invalid or future dates. This covers purchases, sales, expenses, other revenues, partner transactions/loans, party payments, daily labor, stock adjustments and transfers. Cycle-bound records use the same real-calendar-date validation in addition to the cycle window. Historical dates remain allowed.
- The authenticated Staging browser suite now requires **34** selected finance QA scenarios, including the unassigned-balance and future-date regressions.

Application head for this follow-up: `95e275df0b0f88c5e519362c7d1fbf91da2345c9`. Browser assertion head: `c30ac27b7d37f1240c04fb9e812e2633bd6ed89c`. The latest PR validation run **#599** was still running at the time of this documentation update; do not mark these latest changes CI-validated until it completes successfully.

## Orphan party-payment reconciliation refinement — 6 December 2026

A further edge case was identified for historical records whose customer/supplier master row had already been removed before the new deletion guard. Unassigned invoice balances alone were insufficient: old party-level receipts/payments could also remain orphaned.

- The Balance Sheet now groups invoices and party payments by their unresolved party reference, nets them, and separates positive receivables/payables from customer advances and supplier advances.
- Orphan customer receipts reduce unassigned receivables or appear as unassigned customer advances; orphan supplier payments reduce unassigned payables or appear as unassigned supplier advances.
- Unassigned advances are included in total assets/liabilities and shown separately in the Balance Sheet and reconciliation views.
- Expanded the unassigned-balance regression to cover orphan invoices, partial party payments, and advance-only balances while keeping the Balance Sheet in balance.

Application commit: `b78eb796285af1ba07cfaa52280dfa09a6884ff7`. Browser assertion commit: `9f6cae8750c895c1a39fbafeb71fe69652cf189d`. The exact-head PR validation is Actions run **#621**, currently pending; do not mark this refinement validated until it succeeds.

## Unassigned party identity isolation — 6 December 2026

The unassigned-balance calculation now keeps each unresolved party reference in its own bucket instead of netting unrelated unknown customers or suppliers together. A blank party reference is its own bucket; a legacy orphan with a missing master record remains grouped only with invoices/payments carrying that same unresolved ID. This prevents one unknown customer's receipt from reducing another unknown customer's receivable, and likewise for suppliers.

A new QA scenario covers multiple missing IDs and blank IDs, including receivables, payables, customer advances and supplier advances. The authenticated Staging smoke now requires **35** selected finance QA scenarios.

Latest validated code/test head: `d03de932f9898acac0b88755e4c24f1415ba0e23`.

- Push validation: Actions run **47664340442** — passed.
- Pull-request validation: Actions run **47664347399** — passed.
- The authenticated Staging browser smoke passed **2/2** tests, including all **35** selected finance QA scenarios.
- Node, Supabase and migration-planner suite: **48/48 passed**; complete Staging migration history check passed.
- The browser journey remained read-only and asserted zero Supabase REST write requests.
- The unassigned-balance regression now verifies that unresolved non-empty party IDs net only against the same ID, while blank-ID invoices and advances remain separate and are never cross-netted.

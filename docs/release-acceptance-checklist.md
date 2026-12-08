# Mar3y Poultry Farm ERP V7 — Final Release Acceptance Checklist

## Release candidate identity

- Working branch: `release/final-integration`
- Pull request: #5 — Draft / Open / Unmerged
- PR target: `test/staging-browser-smoke`
- Current candidate at checklist creation: `185f326062aef2f8118741ae53301bb80d9c6ea9`
- Staging Supabase project: `kdzuqqxrykbugpovvbgj`
- Production Supabase project: `blhdqgzewggpubfxycwj`

**Release gate:** this checklist is not a production approval. Keep PR #5 unmerged and do not change Production, `main`, GitHub Pages, Google Apps Script deployment, Production Auth settings, or Production data during acceptance.

## 1. Automated code and regression validation

- [x] Party-payment amounts are rounded to two decimals before persistence; amounts rounding to zero are rejected.
- [x] Regression coverage checks customer bank receipts, supplier bank payments, supplier payments funded directly by a partner, party balances, funding ledgers and balance-sheet variance.
- [x] Active V7.1 financial statements display partner-funded refundable deposits as assets and partner loans as liabilities.
- [x] Active payables view displays customer advances rather than presenting refundable deposits as liabilities.
- [x] Inventory report emits one row per item and warehouse using that warehouse's chronological MWAC quantity, average cost and value.
- [x] Exported management P&L explicitly identifies itself as an estimate, not a final accrual statement or audited accounts.
- [x] Party opening-balance form explains positive and negative balance conventions.
- [x] Browser smoke selects 43 in-app Finance QA scenarios and keeps the Staging journey read-only.
- [x] Reconfirm Push CI and PR CI are both successful on the final documentation/checklist HEAD before sign-off.
- [x] Retain the final CI run URLs, exact commit SHA, test totals and zero-REST-write assertion in the PR record.

**Verified candidate:** `73201e886211022eda5fe4ffe75e28c0fed1a01e` — Push CI #705 and PR CI #706 succeeded; 72/72 Node/Supabase/migration-planner tests passed; Chromium 2/2 passed; the authenticated Staging journey asserted all 43 selected Finance QA scenarios passed, zero REST write requests, and no page errors; all 26 tracked Staging migration files were present. The opening-balance explanation and checklist document are included in this validated commit.

**Previous successful automated baseline:** commit `1e0735df0d8592c126a2896404ac83465e59ee93` passed Push CI #698 and PR CI #699 with 71/71 Node tests and 2/2 Chromium tests. The final candidate after the opening-balance helper and this checklist must be validated again; do not transfer this result to a later SHA without a new successful run.

## 2. Staging live acceptance — requires a controlled operator session

- [ ] Google Drive backup: create a fresh backup from the current Staging workspace and confirm the uploaded object, timestamp and version.
- [ ] Restore: restore that backup into a clean test workspace/device and compare representative partners, invoices, payments, inventory movements and cycle records.
- [ ] Stale-version conflict: create two distinct workspace versions, attempt the stale restore/upload path, and confirm that the conflict is surfaced without silently overwriting newer data.
- [ ] Password recovery: request a Staging recovery email, open the link, set a new password, verify sign-in and verify that the recovered session has the expected organization/permissions.
- [ ] Multi-line purchase: use approved test company data on Staging to create a purchase invoice with multiple different items and warehouses, partial payment and a chosen cash/bank method; verify invoice totals, item quantities, each warehouse MWAC balance, supplier balance, payment destination and audit trail.
- [ ] Purchase edit/delete: edit the controlled invoice and verify replacement rather than duplication of stock and cash/bank effects; then delete only the disposable test invoice and verify reversal of its linked effects and inventory.
- [ ] PWA on mobile: install from the intended HTTPS URL on a real supported mobile device, inspect standalone launch/display, icon, splash/manifest behavior and update prompt.
- [ ] Confirm all above against Staging only; the automated browser smoke is intentionally read-only and does not prove these live workflows.

Record operator, date/time, Staging workspace, test invoice reference, device/browser, screenshots or other evidence, and result for every completed item.

## 3. Security and access review

- [ ] Manually review Supabase Auth's Leaked Password Protection setting for the Staging project and record enabled/disabled status and any required plan/configuration detail.
- [ ] Verify password recovery redirect URLs and email delivery only on Staging.
- [ ] Review role-based access for Admin, Manager and restricted users using test accounts; verify that restricted roles cannot write to unauthorized finance, inventory or partner data.
- [ ] Review RLS policies and migration diffs for the Staging project; confirm no service-role secrets or credentials are included in the client bundle or repository.
- [ ] No Production Auth, RLS, migration, data or Cloud Purchases changes are part of this acceptance pass.

## 4. Accounting-policy decisions — explicit business sign-off required

The following policies remain open. Do not silently implement a default accounting treatment or treat current management reports as final accrual accounts.

- [ ] Shared overhead allocation across cycles.
- [ ] Feed, chick and work-in-progress valuation policy.
- [ ] Sales COGS reconciliation from inventory/production into sales.
- [ ] Mortality accounting and valuation.
- [ ] Depreciation method, useful lives, start date and residual values.
- [ ] Loss allocation among partners.
- [ ] Confirm that partner-funded refundable deposits remain identifiable company assets funded by capital; loans remain liabilities.
- [ ] Confirm management compensation rate (default currently 25%, configurable by authorized admin) and residual profit allocation basis at cycle close.

Controls that must remain in force:
- Partner contributions are capital, not fixed profit ownership percentages.
- Management compensation is deducted first from positive net cycle profit; residual allocation uses positive unrepaid partner capital at close.
- Management compensation is separate from the manager's own capital share.
- Capital returns reduce capital; profit withdrawals do not reduce the allocation basis.
- Cycle-close allocation snapshots are pending calculations only, not approvals, payables, GL postings or payments.
- General company transactions may be unassociated with a cycle; pre-opening OPEX is whole-farm expense, and equipment CAPEX is excluded from operational cycle profit.
- Daily production logs and bird sales are cycle-specific.
- No FIFO payment allocation, no invented loss allocation, and no claim that formal COGS is implemented.

## 5. Production readiness — do not execute without separate approval

- [ ] Review all pending migrations and security changes against the exact Staging schema and the intended Production baseline.
- [ ] Confirm a current, restorable Production backup using the approved owner-operated process.
- [ ] Complete a Production migration rehearsal on a representative non-production copy; record checksums, expected schema changes, rollback/restore path and data validation.
- [ ] Complete a cutover rehearsal covering app version, cache/PWA behavior, auth redirects, backups, downtime/rollback owner and post-cutover smoke tests.
- [ ] Re-check RLS, authorization, leaked-password protection, secrets, storage access, backups and audit logs.
- [ ] Obtain explicit accounting-policy sign-off and business-owner cutover approval.
- [ ] Review and approve PR #5 separately; do not merge as part of automated development work.

**Production restriction:** no Production migration, database write, Auth/RLS setting change, Pages change, Apps Script redeployment or Production Cloud Purchases enablement is authorized by this checklist.

## 6. Final sign-off record

- Final validated commit SHA:
- Push CI URL / run:
- PR CI URL / run:
- Node/Supabase/migration-planner result:
- Chromium result:
- In-app Finance QA selected/passed:
- Staging REST write count:
- Staging live acceptance operator and evidence location:
- Accounting-policy approver and date:
- Security reviewer and date:
- Production backup/rehearsal evidence:
- Business-owner release approval:
- PR #5 merge decision:


## 7. Latest validated follow-up candidate — 8 December 2026

The following follow-up fixes are included after the previous automated baseline:

- [x] Historical negative-stock recovery in MWAC: receipts offset prior negative warehouse quantity first; only the positive remainder contributes to on-hand inventory value.
- [x] Retained warehouse-specific negative-stock warnings.
- [x] Normalize partner capital, expenses, other revenues, partner loans and linked cash effects to two decimal places; values rounding to zero are rejected.
- [x] Normalize new cheque amounts before recording.
- [x] When editing a partner-loan repayment, calculate current outstanding excluding the repayment row being replaced, and replace its linked cash/bank effect without duplication.
- [x] Regression tests cover full/partial/multi-layer negative-stock recovery, sub-cent rejection, rounded capital/expense/revenue/loan amounts, loan repayment edit, bank reconciliation and Balance Sheet variance.
- [x] Staging browser smoke selects 45 Finance QA scenarios.

**Validated follow-up commit:** `8d6cb51572e5e414e3a2c5819aef6d55edee1ca0`

**CI:** Push #723 and PR #724 both succeeded; 74/74 Node/Supabase/migration-planner tests passed; Chromium 2/2 passed; all 45 selected in-app Finance QA scenarios passed; all 26 tracked Staging migrations were present; authenticated Staging journey asserted zero REST write requests and no page errors.

These automated results do not complete the live acceptance requirements in sections 2–5. No COGS policy, allocation of losses, depreciation policy, or other unapproved accounting treatment was introduced.

A release is accepted only when the required live tests, explicit policy decisions and approvals are recorded. A green CI run alone is not production acceptance.

## 8. Cycle-linked purchase invoice integrity — 8 December 2026

- [x] Cycle-linked local purchase invoices require an existing open/unlocked cycle and a date within the cycle period.
- [x] Editing an invoice checks its original cycle before replacing linked stock or settlement effects; a closed-cycle invoice cannot be detached or moved to bypass the lock.
- [x] Deleting an invoice checks the cycle lock before removing invoice, stock and settlement records.
- [x] Unassigned whole-farm purchases remain unlinked and can still be used for equipment and pre-opening purchases.
- [x] Added the V7.15 in-app QA scenario and four static regression tests; authenticated Staging smoke requires 46 Finance QA scenarios.
- [x] The Staging browser journey remains read-only: zero REST write requests and no page errors.

**Validated application and regression-test head:** `00afeab9f13a3ef8c6ff7291033a72f154100a0b`

**CI on that exact head:** Push #738 and PR #739 succeeded. Node/Supabase/migration-planner suite: 78/78 passed; Chromium smoke: 2/2 passed; Staging Finance QA: 46/46 passed; all 26 tracked Staging migration files were present.

The CI evidence is automated validation only. It does not replace live company-data purchase acceptance or the outstanding device, backup, password-recovery, accounting-policy and Production cutover gates. No cloud purchase records were created, and no COGS or other unapproved accounting treatment was introduced.


## V7.16 — sales cycle-date and closed-cycle edit regression

The local sales transaction service validates the invoice date before cycle-period validation. For a cycle-linked sales invoice, the date must be within the selected cycle and not in the future. Three in-app QA regressions cover: (1) rejecting a sale outside the cycle without an invoice or cash effect, (2) rejecting a cycle move when the original invoice date is outside the target cycle without changing its existing receipt, and (3) rejecting edits of an invoice from a closed cycle even when the edit attempts to move it to an open cycle. The Staging browser smoke requires all three named scenarios and 50 selected finance QA scenarios to pass.

This is automated local-ledger regression coverage only. It does not constitute a live Staging sale, inventory COGS approval, or Production acceptance.


## V7.16 — Sales cycle-date guard and verified CI

- Sales invoice dates are validated as transaction dates before cycle-period validation; cycle-linked sales must fall inside the selected cycle period.
- Editing a sale from a closed cycle remains blocked even when the edit attempts to move it to another open cycle.
- The V7.16 in-app QA scenarios cover out-of-period sales, moving a sale to a different cycle with a mismatched date, and closed-cycle edit bypass attempts. The Staging browser smoke requires all 50 selected finance QA scenarios, including these three sales scenarios.
- Verified against commit `21671facf576847830b32a9452f95f459ab6f389`: Push run #765 and PR run #766 completed successfully. The static/Node suite passed 79/79, migration tracking confirmed all 26 Staging migration files were present, and the Chromium Staging browser smoke passed.
- The authenticated browser journey remains read-only: it verifies the Staging workspace and checks that no Supabase REST write requests are emitted. It is not a live purchase transaction test and does not approve COGS or inventory valuation policy.

Outstanding release gates remain unchanged: two-device Google Drive backup/restore and stale-version conflict, live password recovery, approved-data Staging purchase create/edit/delete and ledger reconciliation, real-device PWA installation/update check, manual leaked-password protection review, accounting-policy decisions for COGS/WIP/mortality/depreciation/shared costs/loss allocation, and migration-history reconciliation plus backup/cutover rehearsal before any Production release.


## V7.17 — direct-partner payment direction guard

The direct-partner payment method is an outgoing funding route only. It remains valid when a partner pays a company supplier or company expense directly, with the partner contribution linked to that company outflow and without a fictitious treasury/bank movement. It is rejected for incoming sales collections, other revenue receipts, or any generic cash-effect transaction with direction `in`; those receipts must be recorded through an actual company treasury/bank account. Regression coverage verifies the allowed supplier-payment path, inventory and supplier-balance effects, partner-capital movement, and atomic rejection of invalid incoming uses. The authenticated Staging smoke now requires 50 selected finance QA scenarios.


Verified V7.17 commit `8141be19accd45ed1ad0426b268adcd06e9a5583` on 8 December 2026: Push CI #769 and PR CI #770 both completed successfully. The static/Node suite passed 80/80 (0 failed, 0 skipped); Chromium browser smoke passed 2/2; all 26 tracked Staging migration files were present. The authenticated Staging browser journey remained read-only and emitted zero REST write requests. This validation confirms automated controls only; it does not replace approved-data purchase create/edit/delete acceptance or Production release approval.


## V7.18 — inventory item history protection and deletion UI feedback

- [x] Inventory item deletion now runs through the atomic transaction service with the normal `warehouses` delete permission check.
- [x] Deletion is blocked when an item is referenced by any purchase invoice line, stock movement, warehouse transfer, inventory batch, or cycle feed log, or has a non-zero current/opening quantity.
- [x] An unused item with no history and zero quantity can still be deleted.
- [x] The item name is captured before the atomic mutation and written to the audit record; rejected deletion leaves item, purchase, stock, transfer, batch, cycle and audit data unchanged.
- [x] Six other protected delete handlers (daily log, purchase, sale, partner transaction, expense and revenue) now catch service errors and show a danger toast instead of leaving an uncaught UI exception.
- [x] V7.18 in-app QA covers both protected and allowed item deletion. The authenticated read-only Staging browser smoke requires **51** selected finance QA scenarios.

**Validated application head:** `496a6e8bc5edc01ea93c220e44121238bc9e65cc`

**CI on this exact application head:** Push #778 and PR #779 both passed. Node/Supabase/migration-planner suite: **82/82 passed**, 0 failed, 0 skipped; Chromium Staging browser smoke: **2/2 passed**; all **26/26** tracked Staging migration files were present. The authenticated Staging journey stayed read-only.

These automated checks do not replace live Google Drive restore/conflict acceptance, end-to-end password recovery, approved-data Staging purchase acceptance, real-device PWA testing, manual leaked-password protection review, accounting-policy decisions, or Production migration/cutover rehearsal. No Production Supabase, Production Auth, main branch, GitHub Pages, Google Apps Script deployment, or company transaction data was modified.


## V7.19 — partner identity and historical capital/loan protection

- [x] Partner deletion now uses an atomic transaction service rather than directly removing the partner row.
- [x] Deletion is blocked if any capital/withdrawal transaction, partner loan (including fully repaid historical loans), directly linked expense, purchase, daily labor entry, party payment, or cycle profit-allocation snapshot references the partner.
- [x] A partner with no financial or closing-snapshot history can still be deleted.
- [x] Both the legacy and final partner-deletion UI handlers delegate to the guarded service and display the rejection reason.
- [x] V7.19 in-app QA covers each historical reference separately, verifies that rejected deletes leave all source and audit rows unchanged, and checks that an unused partner can be deleted. The authenticated read-only Staging browser smoke now requires **52** selected finance QA scenarios.

**Validated application head:** `fece769b2927b749b23455a29db4b2e3dbdb29e6`

**CI on this exact application head:** Push #784 and PR #785 passed. Node/Supabase/migration-planner suite: **83/83 passed**, 0 failed, 0 skipped; Chromium Staging browser smoke: **2/2 passed**; all **26/26** tracked Staging migration files were present. The authenticated Staging journey remained read-only.

The deletion guard preserves the partner master row because the capital and loan summary engines aggregate against the current partner list; orphaning historical rows would otherwise exclude them from reported partner capital/liabilities and future capital-share calculations. This automated validation does not replace live company-data acceptance or Production release approval.

## V7.20 — employee history deletion guard

- Employee deletion now uses the atomic transaction service.
- Deletion is blocked while daily-labor records reference the employee ID (legacy and current reference keys); this preserves historical labor records and prevents unresolved employee references.
- The employee UI delegates to the guarded service and displays rejection reasons.
- An isolated static regression test verifies both the data guard and the UI delegation.
- This change does not infer employee identity from free-text historical worker names and does not delete or rewrite daily-labor records.

## V7.20 — employee history deletion guard

- Employee deletion uses the atomic transaction service rather than direct array mutation.
- Deletion is blocked when daily-labor records contain a stable employee reference (`employeeId`, `workerId`, or `employee_id`).
- The HR UI surfaces the rejection reason and never directly removes the employee record.
- The legacy `workerName` text is not treated as a stable foreign key; historical names are not inferred or rewritten.
- The regression test verifies service placement, stable-reference checks, and UI delegation.

## V7.21 — invoice outstanding reconciliation

- Sales and purchase outstanding balances are now derived consistently from `invoice total - paid` wherever the invoice totals are available; legacy records without a total retain their stored `remaining` amount.
- Party balance helpers, unassigned party balances, purchase/sales lists, exports, and cycle sales detail use the same calculation.
- The IntegrityEngine emits a warning for a stored `remaining` value that differs from the derived amount. It does not rewrite or repair invoice data.
- The V7.21 in-app QA checks that customer and supplier balances, party statements, and balance-sheet receivables/payables agree even when cached `remaining` values are stale.
- The read-only Staging browser smoke selection increases from 52 to 53 scenarios.

**Latest V7.21 application/test source verification — 8 December 2026:** source baseline commit `e271b63a4e435dbb5732c6d15d9f502c93ffc266` passed Push CI **#825** and PR CI **#826**. The Node/Supabase/migration-planner suite passed **85/85**, Chromium Staging browser smoke passed **2/2**, and all **26/26** tracked Staging migrations were present. The authenticated read-only browser journey required all **53/53** selected Finance QA scenarios to pass, asserted zero Supabase REST write requests, and reported no page errors. This evidence validates automated read-only Staging behavior only; it is not live purchase acceptance or Production approval. The subsequent documentation-only updates do not change the application/test source baseline.

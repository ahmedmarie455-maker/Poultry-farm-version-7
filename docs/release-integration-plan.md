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

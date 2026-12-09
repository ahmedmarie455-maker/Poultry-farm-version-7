# Mar3y Poultry Farm ERP V7 — Personal Farm Edition Scope

**Approved by the owner:** 8 December 2026  
**Working branch:** `integration/v7-mainline-merge-candidate`  
**Purpose:** release the existing ERP for one farm and its owner as soon as safely practical. This is not a SaaS or multi-customer product.

## 1. Product decision

Keep the current application, visual design, farm workflows and financial functionality. Freeze feature development and avoid redesign. Simplify the release architecture around the existing local database and the existing Google Drive backup bridge.

The local browser/PWA database is the operational source of truth. Google Apps Script and Google Drive are for manual backup and restore only, not for live transaction processing or multi-device merge. Use one primary editing device. A second device restores a known backup; independent concurrent edits are not merged.

## 2. Keep for first usable release

- Existing local database persistence and schema compatibility.
- Farm setup, one current operational shed capacity, cycles, planned and actual starting bird counts.
- Daily cycle records, mortality, feed/medicine, sales and cycle close.
- Accounting/journals, cash/banks, customers/suppliers, receivables/payables.
- Partner capital contributions, configurable management fee and contribution-based profit allocation.
- Inventory and MWAC costing, fixed assets/equipment, pre-cycle and general overhead handling.
- Existing reports, balance sheet and partner statements.
- Local JSON export/import and local recovery snapshots.
- Google Drive backup upload and restore, with revision/stale-backup protection.

## 3. Defer or remove from the release critical path

- Supabase Production cutover and all pending Production migrations.
- Supabase live transaction workflows, cloud purchases and multi-device synchronization.
- Multi-user collaboration, complex remote roles and SaaS/multi-tenant product work.
- New reports, features, redesign and nonessential UI polish.
- Supabase-only password recovery and cloud-only workflows.
- Production Pages, Auth, database or Apps Script deployment changes.

Keep existing Supabase code, migrations and Staging work intact; do not delete prior work. They are deferred, not part of the first personal farm release. Keep PR #7 Draft/Open/Unmerged until release gates are met.

## 4. Current code audit and implementation — 8 December 2026

The desired simpler architecture is implemented in the integration candidate:

- `StorageEngine` loads and saves the main database in `localStorage` under `mar3y_erp_v7_db`, migrates legacy V3–V6 keys, detects corrupt data, and rolls back failed local saves.
- `TxService` uses atomic local transactions. The existing finance, inventory, cycle and partner-allocation logic remains in place.
- The root `index.html` is the Personal Farm Edition: it defaults to local mode, does not load the external Supabase SDK, and does not create a Supabase client. The owner creates a local account on first launch; there is no shared/default password. The password is stored as a PBKDF2 hash and the session is local to that device.
- The Personal Farm Edition does not require a separate manager PIN. To move to another device, create a local owner account there and then restore the Drive backup. Backup payloads do not contain passwords or local credentials.
- The separate `/staging/` shell retains Supabase Auth and cloud workflows for isolated testing. Root and Staging intentionally have separate app shells; shared runtime assets remain mirrored.
- Automatic cloud upload is disabled in Personal Farm mode, even if an older saved setting had it enabled. The owner uses manual upload and restore controls through the existing Apps Script bridge.
- `CloudSync` strips passwords, manager PINs and device-specific cloud secrets from backup payloads; it snapshots before restore and protects against stale restore/upload paths.
- Restore user merging now preserves the local owner's ID and credentials when matching the backup by username, and never drops a locally created owner if the backup has a different username or older user list. Unmatched remote accounts remain inactive because the backup intentionally has no credentials.
- Apps Script source and mock-Drive regression tests already exist. The Apps Script README says to keep the existing deployment URL/token and not redeploy for this integration work.
- The root PWA service worker cache is versioned separately and only clears its own `mar3y-erp-` cache namespace; it does not delete the Staging PWA cache.
- Local cycle start distinguishes `plannedBirds` (planning metadata) from `initialCount` (actual placed birds). Settings stores one current shed capacity. A new cycle cannot start without a positive registered capacity or when actual birds exceed capacity; planned birds may exceed current capacity because planning is not actual placement. Existing cycles without a planned count are normalized to their historical actual count.
- The local cycle form displays planned count, actual placed count and current capacity. Updating capacity after expansion affects future cycle starts; it does not rewrite old cycle counts.
- The local mode keeps the existing visual design and does not add new reports or SaaS functionality.

## 5. Validation completed on the current integration candidate — 9 December 2026

**Latest application/test source commit:** `d834330dc34c80f6f6370e4386b6343b8909e927`  
**Validation candidate used by the latest CI pair:** `027631476df57e57bc08534133ab01e8ade1794e` (documentation-only changes after the application/test source commit).  

Both CI workflows passed on that validation candidate:
- Push CI #1101: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48296742311
- PR CI #1102: https://github.com/ahmedmarie455-maker/Poultry-farm-version-7/actions/runs/48296755197
- Each passed **103/103 Node/Supabase/migration/Apps Script tests** and **6/6 Chromium browser tests**, with no test failures.

Coverage includes:
- First-use local owner setup, PBKDF2 password hashing, local sign-in/sign-out, and no default owner credentials.
- Local PWA persistence and offline reopen with the local farm and owner still rendered; no Supabase SDK/network dependency in Personal Farm mode.
- 53 finance/farm QA regression scenarios against the actual local backend, including capital-based partner distribution, management fee, MWAC, purchase/sales effects, cycle-close protections, and reports.
- Simulated localStorage quota failure with rollback to the last committed database.
- Corrupt local database recovery without creating a default owner or discarding the protected original bytes.
- Google Drive restore guards: missing, string, null, zero, negative and unsafe revisions, invalid settings, malformed JSON, and latest-file corruption are rejected before a local snapshot or LocalStorage replacement. Mock-Drive tests also prove the handler does not silently fall back to an older file.
- Separate Staging browser smoke tests remain passing.

PWA integrity tests confirm the root manifest and browser/Apple icon references use the approved Ahmed Marei signature artwork, and root/Staging service-worker cache namespaces remain separate.

**Deployment boundary:** the new server-side restore checks are in the tracked `google-apps-script/Code.gs` source and tested through a mock Drive harness. They have **not** been deployed to the existing Apps Script Web App, and the live deployment has not been independently inspected. The ERP-side validator is in the release candidate, but no GitHub Pages/app deployment or Apps Script redeployment was performed.

Automated checks do not replace the live Google Drive upload/restore rehearsal, real Android PWA test, or owner-led financial walkthrough below.

## 6. Minimum remaining release gates

Use `docs/personal-farm-live-acceptance-runbook.md` as the operator procedure. Its live steps are intentionally non-destructive; the latest Drive backup must not be overwritten or corrupted as a test fixture.

1. Review the full local finance workflow with known expected values: partner capital, configurable management fee and profit split; general/pre-cycle expenses and equipment; purchases/payments; inventory MWAC; cycle costs, mortality, sales, close and reports.
2. Confirm all daily farm workflows use the local transaction/storage path; no cloud-only form may be required for normal farm operation.
3. Follow `docs/personal-farm-live-acceptance-runbook.md` for a normal live connection test, manual Google Drive upload, clean second-device restore, credential/configuration preservation, and offline reopen. Before uploading, inspect the Drive folder: the current script keeps 30 matching backup files and trashes older ones. Do not corrupt or overwrite the current latest Drive file to test rejection; stale-revision and corrupt-backup scenarios are covered by mock-Drive CI tests and may be exercised live only in a separate isolated project/folder with explicit approval. Do not redeploy the existing Apps Script as part of this release rehearsal.
4. Test recovery from failed local save, browser storage exhaustion/corruption, and failed/partial backup.
5. Run a short real Android PWA test: install/open, record and reload data, go offline, reconnect, upload backup, and restore on another device.
6. Fix release-blocking defects only. No new features or redesign.

## 7. Explicit non-goals and safety boundaries

- No Supabase Production migrations, database writes, Auth changes or cutover.
- No Apps Script redeployment, URL/token rotation or Script Property changes.
- No branch deletion, force-push, rebase or PR merge.
- No deletion of existing accounting, inventory, cycle or partner features.
- No weakening of financial validation, transaction atomicity, backup integrity or restore safeguards.
- No claim of multi-device synchronization: a backup is a point-in-time snapshot, not a merge.

## 8. Completion definition

The owner can open the installed PWA, sign in locally, record the full farm and financial workflow without internet, close/reopen the app without losing data, upload a backup to Drive when connected, and restore that backup on a second device without corrupting or silently replacing newer data. All critical accounting scenarios must match independently calculated expected results.

This scope supersedes the earlier enterprise-style / Production-cutover release checklist for the first Personal Farm Edition. Older Staging and Production audits remain historical evidence and are not release blockers unless they expose a defect in the local personal workflow.

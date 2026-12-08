# Mar3y Poultry Farm ERP V7 — Personal Farm Edition Scope

**Approved by the owner:** 8 December 2026  
**Working branch:** `integration/v7-mainline-merge-candidate`  
**Purpose:** release the existing ERP for one farm and its owner as soon as safely practical. This is not a SaaS or multi-customer product.

## 1. Product decision

Keep the current application, visual design, farm workflows and financial functionality. Freeze feature development and avoid redesign. Simplify the release architecture around the existing local database and the existing Google Drive backup bridge.

The local browser/PWA database is the operational source of truth. Google Apps Script and Google Drive are for backup and restore only, not for live transaction processing or multi-device merge. Use one primary editing device. A second device restores a known backup; independent concurrent edits are not merged.

## 2. Keep for first usable release

- Existing local database persistence and schema compatibility.
- Farm setup, sheds/capacity, cycles, planned and actual starting bird counts.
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
- Multi-user collaboration, complex roles and SaaS/multi-tenant product work.
- New reports, features, redesign and nonessential UI polish.
- Live password recovery and other Supabase-only workflows, unless required by the chosen owner login.
- Production Pages, Auth, database or Apps Script deployment changes.

Keep existing Supabase code, migrations and Staging work intact; do not delete prior work. They are deferred, not part of the first personal farm release. Keep PR #7 Draft/Open/Unmerged until release gates are met.

## 4. Current code audit — 8 December 2026

The code already has much of the desired simpler foundation:

- `StorageEngine` loads and saves the main database in `localStorage` under `mar3y_erp_v7_db`, migrates legacy V3–V6 keys, detects corrupt data, and rolls back failed local saves.
- `TxService` has atomic transaction tests and the app includes local recovery snapshots.
- `CloudSync` already talks to the existing Apps Script bridge for backup/restore, removes local passwords and device-specific secrets from backup payloads, preserves local credentials during restore, snapshots before restore, and blocks stale restore/upload paths.
- Automatic cloud upload defaults to off (`cloudAutoSync: false`); manual upload and restore controls already exist.
- Apps Script source and mock-Drive regression tests already exist. The Apps Script README says to keep the existing deployment URL/token and not redeploy for this integration work.
- **Important remaining dependency:** app startup and login still require Supabase Auth. `AuthService.getSession()` calls remote `getUser()` and loads `organization_members`; `AuthService.login()` uses Supabase sign-in. Thus the database is local-first, but the current login path is not fully offline-capable. This must be resolved deliberately before claiming offline-first operation.
- The current app shell still loads Supabase SDK/data-layer scripts and selects Production by default. Do not switch or remove this blindly; first separate the personal local mode from the existing Staging/Production paths.

## 5. Minimum release gates

1. Choose and implement a simple owner-only/local login path that does not require a live Supabase round trip for normal farm operation. Reuse the existing local account/permission model where safe; do not ship a hard-coded default password or weaken password handling accidentally.
2. Prove local persistence after reload, browser restart, PWA relaunch and offline operation.
3. Test the critical financial workflows with known expected values: partner capital, management fee and profit split; general/pre-cycle expenses and equipment; purchases/payments; inventory MWAC; cycle costs, mortality, sales, close and reports.
4. Confirm all critical farm workflows use the local transaction/storage path; cloud-only cycle/capacity forms must not be the only implementation.
5. Test Google Drive ping, manual upload, restore on a clean second device, backup revision/stale conflict, corrupt backup rejection, and preservation of local credentials/configuration.
6. Test recovery from failed local save, browser storage exhaustion/corruption, and failed/partial backup.
7. Run automated tests and a short real-device PWA smoke test. Fix release-blocking defects only.

## 6. Explicit non-goals and safety boundaries

- No Supabase Production migrations, database writes, Auth changes or cutover.
- No Apps Script redeployment, URL/token rotation or Script Property changes.
- No branch deletion, force-push, rebase or PR merge.
- No deletion of existing accounting, inventory, cycle or partner features.
- No weakening of financial validation, transaction atomicity, backup integrity or restore safeguards.
- No claim of multi-device synchronization: a backup is a point-in-time snapshot, not a merge.

## 7. Completion definition

The owner can open the installed PWA, sign in locally, record the full farm and financial workflow without internet, close/reopen the app without losing data, upload a backup to Drive when connected, and restore that backup on a second device without corrupting or silently replacing newer data. All critical accounting scenarios must match independently calculated expected results.

This scope supersedes the earlier enterprise-style / Production-cutover release checklist for the first Personal Farm Edition. Older Staging and Production audits remain historical evidence and are not release blockers unless they expose a defect in the local personal workflow.

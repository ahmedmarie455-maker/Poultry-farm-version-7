# Personal Farm Edition — Live Acceptance Runbook

**Purpose:** complete the remaining operator/device checks without risking the only farm database, the current Drive backup, or older backup history.

**Current validated source:** `d834330dc34c80f6f6370e4386b6343b8909e927`  
**Scope:** one primary editing device; other devices restore point-in-time snapshots only.

## 1. Important boundaries before any live test

- The repository's `google-apps-script/Code.gs` is source code, not proof of what is currently deployed in Google Apps Script. The tracked source now rejects malformed stored backup revisions, but the existing deployed Web App has **not** been redeployed or independently inspected.
- CI executes the checked-in Apps Script source against a mock Drive harness. It proves the source behavior, not the current live deployment.
- The current script keeps at most 30 files named `Mar3y_Backup_*.json` in the `Mar3y ERP Backups` folder. A successful upload trashes older matching backups beyond that limit. Before any live upload, inspect the folder and copy/archive anything that must be retained. Do not assume Upload to Cloud Now is non-destructive to backup history.
- Never paste the Web App token into GitHub, a test report, screenshots, or chat. Keep the existing URL/token unchanged. Do not change Script Properties or redeploy as part of this rehearsal.
- Do not intentionally corrupt, delete, rename, or replace the latest live Drive backup to test rejection. Corrupt-file and stale-revision rejection are covered by automated mock-Drive tests. A destructive live test would require a separate Apps Script deployment, separate Script Properties, and a separate Drive folder with explicit approval.

## 2. Live Google Drive backup/restore — normal path only

### Preflight

- [ ] Confirm the primary device opens the Personal Farm Edition and the owner can sign in.
- [ ] Confirm the local farm data is current and the primary device is the only device being used for edits.
- [ ] Open the existing `Mar3y ERP Backups` folder in Drive and review the number of matching backup files.
- [ ] Archive any older backup files that must be retained before a new upload; the current source keeps 30 matching versions and trashes older ones.
- [ ] In ERP Settings → Cloud Backup, confirm the existing URL and token are still present without copying either value elsewhere.
- [ ] Run **Test connection**. Confirm the result reports a valid connection and the expected backup-presence/revision state.

### Upload from the primary device

- [ ] Use **Upload to Cloud Now** once.
- [ ] Confirm the ERP shows a successful response, not merely a started request or pending status.
- [ ] In Drive, confirm a new timestamped `Mar3y_Backup_*.json` file exists in the expected folder.
- [ ] Confirm the latest file opens as JSON and contains the expected farm snapshot metadata. Do not publish or share the file; it contains business records.
- [ ] Record the upload timestamp and revision in the private acceptance notes. Do not record the token.

### Restore on a clean second device

- [ ] Use a second device/browser profile with no existing farm records.
- [ ] Open the same approved HTTPS app origin. Install the PWA only if that origin is the intended release URL.
- [ ] Create the local owner account first, using the same username as the primary device. Set a local password on the second device; passwords are not included in Drive backups.
- [ ] Enter the same existing Web App URL/token in its local settings, then use **Restore Latest Backup**.
- [ ] Confirm restore completes successfully and the second device remains signed in with its locally created credentials.
- [ ] Compare representative totals and records: farm name, cycle count/status, partner list and capital balances, purchase/sales invoices, customer/supplier balances, inventory quantities/movements, treasury and bank balances, and fixed assets.
- [ ] Reload the second device, then reopen it offline. Confirm the restored farm and local owner remain available.
- [ ] Keep the second device read-only after the rehearsal. Do not create concurrent independent edits or upload from it. The bridge restores snapshots; it does not merge two active ledgers.

## 3. Android PWA smoke test

Use the actual Android device and the intended HTTPS app origin. Do not use an unknown or temporary preview URL as release evidence.

- [ ] Open the app in the supported browser and install it using the browser's install action.
- [ ] Launch from the Android home screen. Confirm standalone app presentation, approved icon, app name, and no broken/blank launch.
- [ ] Sign in with the local owner account.
- [ ] Navigate through dashboard, cycles, partners, inventory, purchases/sales, treasury/bank, and reports without editing business records.
- [ ] Close and reopen the installed PWA. Confirm local sign-in and farm data remain.
- [ ] Disable connectivity and reopen the PWA. Confirm the cached app shell and local data remain usable.
- [ ] Reconnect and confirm the app still reports Local mode. Do not assume that reconnecting triggers a cloud upload; Personal Farm Edition uses manual backup only.
- [ ] Record Android model, Android version, browser version, app origin, install/launch result, offline result, and any console/UI error. Redact account data from screenshots.

## 4. Owner-led financial walkthrough

Use an independent worksheet/calculator and synthetic test values in a disposable test workspace, not live company records, unless the owner explicitly chooses otherwise.

- [ ] Verify capital contributions and closing capital balances by partner.
- [ ] Verify the configurable management-fee rate is applied before partner distribution.
- [ ] Verify the residual profit is allocated by the approved contribution-based capital percentages.
- [ ] Verify refunds/withdrawals and partner loans are not mistaken for capital contributions.
- [ ] Verify pre-cycle setup/equipment costs and recurring cycle expenses appear in the intended reports.
- [ ] Verify inventory MWAC by warehouse and stock movement order.
- [ ] Verify bird count, mortality, feed/labor/medicine costs, sales, and cycle-close restrictions.
- [ ] Independently reconcile cash, bank, receivables/payables, partner ledgers, stock, and fixed assets.
- [ ] Record the expected value, ERP value, difference, and owner sign-off for each check. Do not introduce unapproved COGS, WIP, depreciation, mortality, shared-cost, or loss-allocation policy.

## 5. Automated evidence already available

The latest matching-head CI run must be checked before using this runbook:

- Push CI and PR CI both passed on the current release candidate.
- Browser tests cover the local owner, local/offline PWA, 53 finance/farm QA scenarios, local save failure, corrupt local database recovery, and rejection of malformed Drive restore revisions before local snapshot or replacement.
- Mock Apps Script tests cover valid backup/restore, stale revision conflict, malformed payloads/revisions, corrupt stored JSON, invalid stored revision, and 30-file retention.

Automated evidence does not establish that the existing deployed Apps Script source matches the repository or that a real Android device has passed.

## 6. Release evidence record

Complete privately after the operator tests:

- Primary device / OS / browser:
- Second device / OS / browser:
- Approved app origin:
- Apps Script connection test result:
- Drive folder file count before upload:
- Backup filename / timestamp / revision:
- Restore result and comparison notes:
- Offline reopen result:
- Android standalone install result:
- Financial reconciliation evidence location:
- Unresolved differences:
- Owner acceptance decision:

**Do not mark the release accepted while any required gate is incomplete or any financial difference is unexplained.**

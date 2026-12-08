# Google Drive backup revision guard — remediation plan

Status: source remediation implemented on the integration branch and verified by Push CI #849 on candidate commit `24fabc12c96deb8fa5acdf5bdf930dbf04c3cc10`; 92/92 Node tests passed, including the malformed-revision matrix. The currently deployed Apps Script version remains untouched. Live Google Drive acceptance and deployment verification remain pending.
Date: 8 December 2026.

## Current behavior

The current google-apps-script/Code.gs converts the incoming revision using Number(req.backup._lastSavedAt || 0), then only rejects it when currentRevision and incomingRevision are both truthy and incomingRevision is lower. This fails open for missing, zero, negative, or non-finite revisions. A malformed payload can reach Drive file creation and the stored revision may be replaced by server time.

## Implemented source behavior (integration branch)

Validate the revision before getBackupFolder_(), folder.createFile(), or any Script Property update:

1. Read the raw value without an `|| 0` fallback.
2. Require a JSON number; numeric strings and coercible values are rejected.
3. Require Number.isSafeInteger(revision) && revision > 0.
4. If a current revision exists, reject an incoming revision lower than it. Equal revisions remain accepted for compatibility with existing retry behavior; this can create duplicate backup files until a stable backup ID/idempotency key is introduced.
5. On invalid or stale input, return an error before any Drive or revision mutation.
6. Preserve the existing conflict response fields for valid-but-stale revisions so the ERP conflict UI remains compatible.
7. Never use server time to disguise a missing or malformed client revision.

## Acceptance matrix

| Current cloud revision | Incoming _lastSavedAt | Expected result | Drive/revision mutation |
|---:|---|---|---|
| 0 | positive safe integer | accept | one new file; revision updated |
| positive | greater | accept | one new file; revision updated |
| positive | equal | accept (legacy retry compatibility) | a new file may be created |
| positive | lower | stale conflict | none |
| positive | missing / null / 0 / negative | reject malformed | none |
| positive | NaN / Infinity / non-numeric / unsafe integer | reject malformed | none |

Equal revisions are intentionally accepted for backward compatibility. This is not full idempotency: a repeated equal-revision request may create another Drive file. A future protocol version should add a stable backup ID and deduplicate retries.

## Automated test coverage added

`tests/google-apps-script-backup.test.cjs` now covers:
- Missing, null, zero, negative, string garbage, NaN, Infinity and unsafe-integer revision cases.
- For each rejected case, assert ok === false, active file count unchanged, latest revision unchanged, and restore still returns the previous backup.
- Older revision returns the existing STALE_BACKUP contract and does not create a file.
- Valid increasing revision saves and restores correctly.
- Verify validation happens before Drive folder/file creation and before latest-file/revision Script Property updates.

## CI verification

Push CI #849 completed successfully on documentation head `7d0681c836bdd3ddd7d2fa884d6cd32fd9a6223c`, whose application/source baseline is `24fabc12c96deb8fa5acdf5bdf930dbf04c3cc10`. The workflow reports 92/92 Node tests passed, 0 failed, migration tracking passed for all 26 files, Auth/static safeguards passed, and Chromium Staging smoke passed 2/2. The Apps Script revision-guard harness is included in the Node suite. This is source-level/mock-Drive verification only; it does not prove behavior in the live Apps Script deployment.

## Deployment and live acceptance

No live Apps Script change has been made. The user has authorized source and deployment changes. Before deploying, preserve the current Script Properties and deployment URL, export/backup the current deployed script, verify the integration-branch CI, then test against a controlled Drive folder:

1. Authenticated ping.
2. Upload a small approved test backup.
3. Restore on a second browser/device.
4. Send a stale revision and verify conflict with no new Drive file.
5. Send missing/zero/invalid revisions and verify rejection with no data mutation.

Do not rotate the shared token or change the Web App URL as part of this fix. Do not use actual farm/financial records as test payloads.

## Source implementation notes

- `google-apps-script/Code.gs` validates `_lastSavedAt` as a positive safe-integer JSON number before calling `getBackupFolder_()` or mutating Drive/backup Script Properties.
- Missing, null, zero, negative, non-numeric, numeric-string, non-finite and unsafe-integer values are rejected with `INVALID_BACKUP_REVISION`.
- A malformed stored revision is rejected with `INVALID_STORED_BACKUP_REVISION`.
- Existing `STALE_BACKUP` conflict fields are preserved.
- Automated tests assert no folder/file/latest-pointer/revision mutation and that restore still returns the prior valid snapshot.

# Google Drive backup revision guard — remediation plan

Status: proposal only; not applied to Apps Script source or deployment.
Date: 8 December 2026.

## Current behavior

The current google-apps-script/Code.gs converts the incoming revision using Number(req.backup._lastSavedAt || 0), then only rejects it when currentRevision and incomingRevision are both truthy and incomingRevision is lower. This fails open for missing, zero, negative, or non-finite revisions. A malformed payload can reach Drive file creation and the stored revision may be replaced by server time.

## Required behavior after explicit authorization

Validate the revision before getBackupFolder_(), folder.createFile(), or any Script Property update:

1. Read the raw value without an `|| 0` fallback.
2. Require a numeric value (or a canonical numeric string only if backward compatibility is explicitly approved).
3. Require Number.isSafeInteger(revision) && revision > 0.
4. If a current revision exists, require the incoming revision to be greater than or equal to it.
5. On invalid or stale input, return an error before any Drive or revision mutation.
6. Preserve the existing conflict response fields for valid-but-stale revisions so the ERP conflict UI remains compatible.
7. Never use server time to disguise a missing or malformed client revision.

## Acceptance matrix

| Current cloud revision | Incoming _lastSavedAt | Expected result | Drive/revision mutation |
|---:|---|---|---|
| 0 | positive safe integer | accept | one new file; revision updated |
| positive | greater | accept | one new file; revision updated |
| positive | equal | policy decision required | no implicit assumption |
| positive | lower | stale conflict | none |
| positive | missing / null / 0 / negative | reject malformed | none |
| positive | NaN / Infinity / non-numeric / unsafe integer | reject malformed | none |

The equal-revision case must be explicitly decided before implementation. If duplicate retries are expected, prefer idempotency keyed by a stable backup ID rather than accepting arbitrary equal timestamps.

## Required automated tests

Extend tests/google-apps-script-backup.test.cjs with:
- Missing, null, zero, negative, string garbage, NaN, Infinity and unsafe-integer revision cases.
- For each rejected case, assert ok === false, active file count unchanged, latest revision unchanged, and restore still returns the previous backup.
- Older revision returns the existing STALE_BACKUP contract and does not create a file.
- Valid increasing revision saves and restores correctly.
- Verify validation happens before Drive folder/file creation and before latest-file/revision Script Property updates.

## Deployment and live acceptance

No live Apps Script change has been made. Before applying this remediation, obtain explicit authorization for source/deployment change, preserve the current Script Properties and deployment URL, export/backup the current script, run the Node harness, then test against a controlled Drive folder:

1. Authenticated ping.
2. Upload a small approved test backup.
3. Restore on a second browser/device.
4. Send a stale revision and verify conflict with no new Drive file.
5. Send missing/zero/invalid revisions and verify rejection with no data mutation.

Do not rotate the shared token or change the Web App URL unless separately approved. Do not use actual farm/financial records as test payloads.
# Mar3y ERP V7 — Google Drive Backup

This folder documents the Apps Script backup bridge already used by the ERP.

## Existing working deployment

**Keep using the current deployed Web App.** You do not need to create a new Apps Script project, edit `Code.gs`, create a new deployment, change its URL, or replace its existing token for this integration work.

**Deployment boundary:** the repository's `Code.gs` now contains additional fail-closed restore checks, but this source update has **not** been deployed to the existing Web App. The current deployed script was left unchanged and has not been independently inspected. The ERP client also validates restore payloads before writing to local storage. Do not assume the server-side checks are live until a separately approved deployment and verification are completed.

In ERP Settings → Cloud Backup, keep the current Web App URL and token as they are. The ERP's Test connection sends the authenticated `ping` action and accepts the existing response contract:

```json
{
  "ok": true,
  "hasBackup": true,
  "latestRevision": 123456789
}
```

When no backup exists yet, `hasBackup` is `false` and `latestRevision` is `0`. The ping does not restore, upload, or overwrite backup data.

## Normal operation — Personal Farm Edition

- Use **Test connection** to confirm the current URL and token still work.
- Use **Upload to Cloud Now** when you want to create a manual backup.
- Automatic cloud upload is disabled in Personal Farm Edition. Do not enable or rely on automatic upload for this release.
- On another device, create the local owner account using the same username as the original device, enter the same existing Web App URL and token, then use **Restore Latest Backup**.
- Keep one primary editing device. A second device restores a point-in-time snapshot; concurrent independent edits are not merged.

The script stores up to 30 timestamped backup files in the **Mar3y ERP Backups** Drive folder.

## Important security and restore notes

- Backup payloads exclude local passwords, password hashes/salts, manager recovery PIN, Apps Script URL, and shared token.
- Restore preserves the current device's local credentials and backup configuration.
- On a clean device, create its local owner account before restoring and use the same username as the source device if you want that local credential to be retained. Custom accounts that have no matching local credential are restored disabled and must be recreated/reset by the administrator.
- The shared token is stored in the device's local app settings. Anyone with full access to browser/device storage may be able to retrieve it. This bridge is a simple private backup transport, not enterprise-grade identity or concurrent multi-user authorization.
- A backup is successful only when Apps Script returns a successful JSON response. If the browser blocks access to the Apps Script response, do not treat the upload as successful.

- Restore refuses malformed JSON, invalid settings payloads, or a missing/non-numeric/non-positive/unsafe `_lastSavedAt` revision. It returns an error instead of treating a damaged snapshot as revision zero or silently falling back to an older file.
- The ERP independently validates the restored revision and settings before creating a pre-restore snapshot or writing to LocalStorage. This client-side guard protects local farm data even if a deployed bridge is older or returns a malformed response.
- Restore should be rehearsed on a clean second device before relying on it for the only copy of farm data.

## Changes to the Apps Script

No Apps Script change is required or requested for the current integration. The deployed script and its existing URL/token remain the source of truth. Do not redeploy or rotate the token as part of this Release Candidate work.

# Mar3y ERP V7 — Google Drive Backup

This folder documents the Apps Script backup bridge already used by the ERP.

## Existing working deployment

**Keep using the current deployed Web App.** You do not need to create a new Apps Script project, edit `Code.gs`, create a new deployment, change its URL, or replace its existing token for this integration work.

In ERP Settings → Cloud Backup, keep the current Web App URL and token as they are. The ERP's Test connection sends the authenticated `ping` action and accepts the existing response contract:

```json
{
  "ok": true,
  "hasBackup": true,
  "latestRevision": 123456789
}
```

When no backup exists yet, `hasBackup` is `false` and `latestRevision` is `0`. The ping does not restore, upload, or overwrite backup data.

## Normal operation

- Use **Test connection** to confirm the current URL and token still work.
- Use **Upload to Cloud Now** to upload a backup.
- Automatic upload can remain enabled in ERP Settings.
- On another device, enter the same existing Web App URL and token, then use **Restore Latest Backup**.
- Keep one primary editing device in this phase. Concurrent independent editing is not merged.

The script stores up to 30 timestamped backup files in the **Mar3y ERP Backups** Drive folder.

## Important security and restore notes

- Backup payloads exclude local passwords, password hashes/salts, manager recovery PIN, Apps Script URL, and shared token.
- Restore preserves the current device's local credentials and backup configuration.
- On a clean device, built-in default accounts require a password change. Custom accounts without local credentials are restored disabled and must be recreated/reset by the administrator.
- The shared token is stored in the device's local app settings. Anyone with full access to browser/device storage may be able to retrieve it. This bridge is a simple private backup transport, not enterprise-grade identity or concurrent multi-user authorization.
- A backup is successful only when Apps Script returns a successful JSON response. If the browser blocks access to the Apps Script response, do not treat the upload as successful.

## Changes to the Apps Script

No Apps Script change is required or requested for the current integration. The deployed script and its existing URL/token remain the source of truth. Do not redeploy or rotate the token as part of this Release Candidate work.

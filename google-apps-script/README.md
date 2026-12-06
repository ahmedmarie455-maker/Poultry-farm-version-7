# Mar3y ERP V7 — Google Drive Backup Setup

This Apps Script is a small backup bridge only. It does not host the ERP or replace local storage.

## 1. Create the Apps Script project

1. Open https://script.google.com/ while signed in to the Google account that owns the Drive backups.
2. Create a new project named **Mar3y ERP Drive Backup**.
3. Replace the contents of `Code.gs` with the code in this folder.
4. Open **Project Settings → Script Properties → Add script property**.
5. Set the property name to `MAR3Y_BACKUP_TOKEN` and the value to a newly generated, random secret (at least 32 characters). Do not reuse an account password or a secret already pasted into a chat.
6. Save the project. The token is stored in Script Properties, not in the source code.

## 2. Deploy

For an existing deployment, open **Deploy → Manage deployments**, edit the Web App deployment, select **New version**, and deploy. This normally preserves the existing `/exec` URL. For a first deployment, choose **Deploy → New deployment**.

1. Select type **Web app**.
2. Set **Execute as: Me**.
3. Set **Who has access: Anyone**. The script checks the shared secret before reading or writing backups.
4. Deploy and authorize Google Drive access when prompted.
5. Copy the Web App URL ending in `/exec` and use that URL in ERP Settings.

## 3. Configure Mar3y ERP

In ERP Settings → Cloud Backup:

- Paste the Web App URL.
- Paste the exact same secret from Script Properties into the Backup Token field.
- Enable automatic backup after save.
- Save the settings.
- Use **Test connection** first. It validates the token and performs read-only Google Drive access checks, including the configured backup folder/latest file when present. It does not restore, create folders/files, or change backup data.
- Use **Upload to Cloud Now** once to create the first backup.

The script creates a **Mar3y ERP Backups** folder in the Google account's Drive and retains up to 30 timestamped backup files.

## 4. Restore on another device

1. Open the same deployed V7 app on the new device.
2. Open Settings → Cloud Backup.
3. Enter the same Web App URL and secret token.
4. Save settings, then choose **Restore Latest Backup**.
5. Review the local-newer-data warning if it appears.

## Important security and operating notes

- The backup payload intentionally excludes local passwords, password hashes/salts, the manager recovery PIN, the Apps Script URL, and the shared token.
- On a device that already has local user credentials, restore keeps those credentials while restoring the users' names, roles, permissions, and active status.
- On a clean device, built-in default accounts can use that device's default credentials and must change them. Custom accounts without local credentials are restored disabled and must be recreated/reset by the administrator.
- The shared token must be a newly generated random secret of at least 32 characters. It is stored in that device's local app settings. Anyone with full access to the device/browser storage can potentially retrieve it. This is a simple private backup bridge, not enterprise-grade identity or multi-user authorization.
- Use one primary editing device in this phase. Other devices should restore the latest backup; concurrent independent editing is not merged.
- A backup is considered successful only when Apps Script returns a successful JSON response. If the browser blocks cross-origin access to the Apps Script response, do not treat the upload as successful; test from the deployed app before relying on it.

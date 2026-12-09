/**
 * Mar3y ERP V7 — Google Drive Backup Bridge
 *
 * Deploy as a Google Apps Script Web App:
 * Execute as: Me
 * Who has access: Anyone
 *
 * SECURITY:
 * 1) Set Script Property MAR3Y_BACKUP_TOKEN to a long random secret (32+ characters).
 * 2) Never store the token in this source file or commit it to Git.
 * 3) Enter the exact same secret in the app's Cloud Backup Token field.
 *
 * This is a backup transport only. It is not an ERP backend or transaction database.
 */
const MAR3Y_PROP_TOKEN = "MAR3Y_BACKUP_TOKEN";
const MAR3Y_FOLDER_NAME = "Mar3y ERP Backups";
const MAR3Y_KEEP_VERSIONS = 30;
const MAR3Y_PROP_FOLDER = "MAR3Y_BACKUP_FOLDER_ID";
const MAR3Y_PROP_LATEST = "MAR3Y_BACKUP_LATEST_FILE_ID";
const MAR3Y_PROP_REVISION = "MAR3Y_BACKUP_LATEST_CLIENT_REVISION";

function doGet(e) {
  return json_({ ok: false, error: "Use POST with action=restore or action=backup" });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const raw = e && e.postData && e.postData.contents;
    if (!raw) return json_({ ok: false, error: "Empty request" });
    const req = JSON.parse(raw);
    const props = PropertiesService.getScriptProperties();
    const configuredToken = String(props.getProperty(MAR3Y_PROP_TOKEN) || "");
    if (configuredToken.length < 32 || !req || typeof req.token !== "string" || req.token !== configuredToken) {
      return json_({ ok: false, error: "Unauthorized" });
    }

    // Lightweight authenticated health check. It never reads or writes backup contents.
    if (req.action === "ping") {
      return json_({
        ok: true,
        hasBackup: Boolean(props.getProperty(MAR3Y_PROP_LATEST)),
        latestRevision: Number(props.getProperty(MAR3Y_PROP_REVISION) || 0)
      });
    }
    if (req.action === "restore") return restoreLatest_();
    if (req.action !== "backup") return json_({ ok: false, error: "Unknown action" });
    if (!req.backup || typeof req.backup !== "object" ||
        !req.backup.settings || typeof req.backup.settings !== "object" ||
        Array.isArray(req.backup.settings)) {
      return json_({ ok: false, error: "Invalid backup payload" });
    }

    const serialized = JSON.stringify(req.backup);
    if (serialized.length > 4500000) return json_({ ok: false, error: "Backup exceeds the 4.5 MB limit" });
    if (!lock.tryLock(20000)) return json_({ ok: false, error: "Backup is busy; retry shortly" });

    try {
      // Validate the client revision before touching Drive or backup Script Properties.
      // The ERP sends _lastSavedAt as a JSON number; strings and coercible values fail closed.
      const rawIncomingRevision = req.backup._lastSavedAt;
      if (typeof rawIncomingRevision !== "number" ||
          !Number.isSafeInteger(rawIncomingRevision) ||
          rawIncomingRevision <= 0) {
        return json_({ ok: false, error: "INVALID_BACKUP_REVISION" });
      }
      const incomingRevision = rawIncomingRevision;

      const rawCurrentRevision = props.getProperty(MAR3Y_PROP_REVISION);
      const currentRevision = rawCurrentRevision === null ? 0 : Number(rawCurrentRevision);
      if (rawCurrentRevision !== null &&
          (!/^(0|[1-9][0-9]*)$/.test(rawCurrentRevision) ||
           !Number.isSafeInteger(currentRevision))) {
        return json_({ ok: false, error: "INVALID_STORED_BACKUP_REVISION" });
      }
      if (currentRevision > 0 && incomingRevision < currentRevision) {
        return json_({
          ok: false,
          conflict: true,
          error: "STALE_BACKUP",
          latestRevision: currentRevision,
          incomingRevision: incomingRevision
        });
      }

      // Equal revisions remain accepted for compatibility with existing retry behavior.
      // A stable backup ID is needed before equal-revision retries can be fully idempotent.
      const folder = getBackupFolder_(props);
      const stamp = new Date();
      const fileName = "Mar3y_Backup_" + Utilities.formatDate(stamp, Session.getScriptTimeZone(), "yyyyMMdd_HHmmss") + ".json";
      const file = folder.createFile(fileName, serialized, MimeType.PLAIN_TEXT);
      props.setProperty(MAR3Y_PROP_LATEST, file.getId());
      props.setProperty(MAR3Y_PROP_REVISION, String(incomingRevision));
      pruneOldBackups_(folder, file.getId());

      return json_({
        ok: true,
        fileId: file.getId(),
        savedAt: stamp.toISOString(),
        revision: incomingRevision
      });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function restoreLatest_() {
  const props = PropertiesService.getScriptProperties();
  const fileId = props.getProperty(MAR3Y_PROP_LATEST);
  if (!fileId) return json_({ ok: false, empty: true, error: "No cloud backup exists yet" });
  try {
    const file = DriveApp.getFileById(fileId);
    const backup = JSON.parse(file.getBlob().getDataAsString("UTF-8"));
    if (!backup || typeof backup !== "object" || Array.isArray(backup) ||
        !backup.settings || typeof backup.settings !== "object" ||
        Array.isArray(backup.settings)) {
      return json_({ ok: false, error: "Stored backup is invalid" });
    }
    const rawRevision = backup._lastSavedAt;
    if (typeof rawRevision !== "number" ||
        !Number.isSafeInteger(rawRevision) ||
        rawRevision <= 0) {
      return json_({ ok: false, error: "Stored backup revision is invalid" });
    }
    return json_({
      ok: true,
      backup: backup,
      fileName: file.getName(),
      savedAt: file.getLastUpdated().toISOString(),
      revision: rawRevision
    });
  } catch (err) {
    return json_({ ok: false, error: "Cannot read latest backup: " + String(err && err.message || err) });
  }
}

function getBackupFolder_(props) {
  const existingId = props.getProperty(MAR3Y_PROP_FOLDER);
  if (existingId) {
    try { return DriveApp.getFolderById(existingId); } catch (_) {}
  }
  const folders = DriveApp.getFoldersByName(MAR3Y_FOLDER_NAME);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(MAR3Y_FOLDER_NAME);
  props.setProperty(MAR3Y_PROP_FOLDER, folder.getId());
  return folder;
}

function pruneOldBackups_(folder, latestId) {
  const files = [];
  const iterator = folder.getFiles();
  while (iterator.hasNext()) {
    const file = iterator.next();
    if (/^Mar3y_Backup_.*\.json$/.test(file.getName())) files.push(file);
  }
  files.sort(function(a, b) { return b.getLastUpdated().getTime() - a.getLastUpdated().getTime(); });
  // Keep the latest file plus at most 29 older versions (30 total).
  let keptOlder = 0;
  files.forEach(function(file) {
    if (file.getId() === latestId) return;
    if (keptOlder < MAR3Y_KEEP_VERSIONS - 1) {
      keptOlder++;
    } else {
      file.setTrashed(true);
    }
  });
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

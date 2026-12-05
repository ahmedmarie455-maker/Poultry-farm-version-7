/**
 * Mar3y ERP V7 — Google Drive Backup Bridge
 *
 * Deploy as a Google Apps Script Web App:
 * Execute as: Me
 * Who has access: Anyone
 *
 * IMPORTANT:
 * 1) Replace CHANGE_ME_WITH_A_LONG_RANDOM_SECRET below.
 * 2) Deploy a new Web App version and copy its /exec URL into Mar3y ERP.
 * 3) Enter the exact same secret in the app's Cloud Backup Token field.
 *
 * This is a backup transport only. It is not an ERP backend or transaction database.
 */
const MAR3Y_BACKUP_TOKEN = "CHANGE_ME_WITH_A_LONG_RANDOM_SECRET";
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
    if (!req || req.token !== MAR3Y_BACKUP_TOKEN || MAR3Y_BACKUP_TOKEN.indexOf("CHANGE_ME_") === 0) {
      return json_({ ok: false, error: "Unauthorized" });
    }

    if (req.action === "restore") return restoreLatest_();
    if (req.action !== "backup") return json_({ ok: false, error: "Unknown action" });
    if (!req.backup || typeof req.backup !== "object" || !req.backup.settings) {
      return json_({ ok: false, error: "Invalid backup payload" });
    }

    const serialized = JSON.stringify(req.backup);
    if (serialized.length > 4500000) return json_({ ok: false, error: "Backup exceeds the 4.5 MB limit" });
    if (!lock.tryLock(20000)) return json_({ ok: false, error: "Backup is busy; retry shortly" });

    try {
      const props = PropertiesService.getScriptProperties();
      const folder = getBackupFolder_(props);
      const incomingRevision = Number(req.backup._lastSavedAt || 0);
      const currentRevision = Number(props.getProperty(MAR3Y_PROP_REVISION) || 0);
      if (currentRevision && incomingRevision && incomingRevision < currentRevision) {
        return json_({
          ok: false,
          conflict: true,
          error: "STALE_BACKUP",
          latestRevision: currentRevision,
          incomingRevision: incomingRevision
        });
      }

      const stamp = new Date();
      const fileName = "Mar3y_Backup_" + Utilities.formatDate(stamp, Session.getScriptTimeZone(), "yyyyMMdd_HHmmss") + ".json";
      const file = folder.createFile(fileName, serialized, MimeType.PLAIN_TEXT);
      props.setProperty(MAR3Y_PROP_LATEST, file.getId());
      props.setProperty(MAR3Y_PROP_REVISION, String(incomingRevision || stamp.getTime()));
      pruneOldBackups_(folder, file.getId());

      return json_({
        ok: true,
        fileId: file.getId(),
        savedAt: stamp.toISOString(),
        revision: incomingRevision || stamp.getTime()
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
    if (!backup || typeof backup !== "object" || !backup.settings) {
      return json_({ ok: false, error: "Stored backup is invalid" });
    }
    return json_({
      ok: true,
      backup: backup,
      fileName: file.getName(),
      savedAt: file.getLastUpdated().toISOString(),
      revision: Number(backup._lastSavedAt || 0)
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
  let kept = 0;
  files.forEach(function(file) {
    if (file.getId() === latestId || kept < MAR3Y_KEEP_VERSIONS) {
      kept++;
    } else {
      file.setTrashed(true);
    }
  });
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

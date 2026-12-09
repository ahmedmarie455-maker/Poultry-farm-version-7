const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("google-apps-script/Code.gs", "utf8");

function createHarness() {
  const properties = new Map();
  const folders = new Map();
  const files = new Map();
  let nextId = 0;

  const scriptProperties = {
    getProperty(key) { return properties.has(key) ? properties.get(key) : null; },
    setProperty(key, value) { properties.set(key, String(value)); return this; }
  };

  class MockFile {
    constructor(name, content) {
      this.id = "file-" + (++nextId);
      this.name = name;
      this.content = content;
      this.updated = new Date();
      this.trashed = false;
      files.set(this.id, this);
    }
    getId() { return this.id; }
    getName() { return this.name; }
    getLastUpdated() { return this.updated; }
    getBlob() { return { getDataAsString: () => this.content }; }
    setTrashed(value) { this.trashed = Boolean(value); }
  }

  class MockFolder {
    constructor(name) {
      this.id = "folder-" + (++nextId);
      this.name = name;
      this.items = [];
      folders.set(this.id, this);
    }
    getId() { return this.id; }
    createFile(name, content) {
      const file = new MockFile(name, content);
      this.items.push(file);
      return file;
    }
    getFiles() {
      const active = this.items.filter(file => !file.trashed);
      let index = 0;
      return {
        hasNext() { return index < active.length; },
        next() { return active[index++]; }
      };
    }
  }

  const DriveApp = {
    createFolder(name) { return new MockFolder(name); },
    getFolderById(id) {
      if (!folders.has(id)) throw new Error("Folder not found");
      return folders.get(id);
    },
    getFoldersByName(name) {
      const matches = [...folders.values()].filter(folder => folder.name === name);
      let index = 0;
      return {
        hasNext() { return index < matches.length; },
        next() { return matches[index++]; }
      };
    },
    getFileById(id) {
      if (!files.has(id) || files.get(id).trashed) throw new Error("File not found");
      return files.get(id);
    }
  };

  const context = {
    PropertiesService: { getScriptProperties: () => scriptProperties },
    DriveApp,
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    Utilities: { formatDate: date => date.toISOString().replace(/[-:]/g, "").replace(/\\..*/, "").replace("T", "_") },
    Session: { getScriptTimeZone: () => "Africa/Cairo" },
    MimeType: { PLAIN_TEXT: "text/plain" },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput(value) {
        return {
          value: String(value),
          mimeType: "",
          setMimeType(type) { this.mimeType = type; return this; },
          getContent() { return this.value; }
        };
      }
    }
  };

  vm.runInNewContext(source, context, { filename: "Code.gs" });

  return {
    properties,
    folders,
    files,
    post(body) {
      const event = body === null ? {} : { postData: { contents: JSON.stringify(body) } };
      const response = context.doPost(event);
      return JSON.parse(response.getContent());
    },
    activeFileCount() {
      return [...files.values()].filter(file => !file.trashed).length;
    },
    folderCount() { return folders.size; },
    setToken(value) { scriptProperties.setProperty("MAR3Y_BACKUP_TOKEN", value); }
  };
}

test("Apps Script fails closed when the Script Property token is missing or incorrect", () => {
  const h = createHarness();
  const payload = { action: "backup", token: "wrong", backup: { settings: {}, _lastSavedAt: 1 } };
  assert.equal(h.post(payload).error, "Unauthorized");
  h.setToken("too-short");
  assert.equal(h.post({ ...payload, token: "too-short" }).error, "Unauthorized");
  h.setToken("test-secret-32-characters-minimum");
  assert.equal(h.post(payload).error, "Unauthorized");
});

test("Apps Script rejects malformed requests and unknown actions", () => {
  const h = createHarness();
  h.setToken("test-secret-32-characters-minimum");
  assert.equal(h.post(null).error, "Empty request");
  assert.equal(h.post({ action: "unknown", token: "test-secret-32-characters-minimum" }).error, "Unknown action");
  assert.equal(h.post({ action: "backup", token: "test-secret-32-characters-minimum", backup: {} }).error, "Invalid backup payload");
  assert.equal(h.post({
    action: "backup",
    token: "test-secret-32-characters-minimum",
    backup: { settings: "not-an-object", _lastSavedAt: 1 }
  }).error, "Invalid backup payload");
});

test("backup stores a JSON snapshot and restore returns the latest payload", () => {
  const h = createHarness();
  h.setToken("test-secret-32-characters-minimum");
  const backup = { settings: { farmName: "QA farm" }, cycles: [{ id: "C1" }], _lastSavedAt: 1000 };
  const saved = h.post({ action: "backup", token: "test-secret-32-characters-minimum", backup });
  assert.equal(saved.ok, true);
  assert.equal(saved.revision, 1000);
  assert.equal(h.activeFileCount(), 1);

  const restored = h.post({ action: "restore", token: "test-secret-32-characters-minimum" });
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.backup, backup);
  assert.equal(restored.revision, 1000);
});

test("stale backup revisions are rejected without replacing the latest snapshot", () => {
  const h = createHarness();
  h.setToken("test-secret-32-characters-minimum");
  const token = "test-secret-32-characters-minimum";
  assert.equal(h.post({ action: "backup", token, backup: { settings: {}, _lastSavedAt: 3000 } }).ok, true);
  const stale = h.post({ action: "backup", token, backup: { settings: {}, _lastSavedAt: 2999 } });
  assert.equal(stale.ok, false);
  assert.equal(stale.conflict, true);
  assert.equal(stale.error, "STALE_BACKUP");
  assert.equal(h.activeFileCount(), 1);
  assert.equal(h.post({ action: "restore", token }).revision, 3000);
});

test("backup retention keeps the latest file plus no more than 29 older versions", () => {
  const h = createHarness();
  h.setToken("test-secret-32-characters-minimum");
  const token = "test-secret-32-characters-minimum";
  for (let revision = 1; revision <= 35; revision++) {
    const result = h.post({ action: "backup", token, backup: { settings: {}, _lastSavedAt: revision } });
    assert.equal(result.ok, true, "backup " + revision + " should succeed");
    assert.ok(h.activeFileCount() <= 30, "active backup count exceeded 30 at revision " + revision);
  }
  assert.equal(h.activeFileCount(), 30);
  assert.equal(h.post({ action: "restore", token }).revision, 35);
});


test("authenticated ping reports backup presence without returning or changing backup data", () => {
  const h = createHarness();
  const token = "test-secret-32-characters-minimum";
  h.setToken(token);
  assert.deepEqual(h.post({ action: "ping", token }), {
    ok: true,
    hasBackup: false,
    latestRevision: 0
  });
  const backup = { settings: { farmName: "QA" }, _lastSavedAt: 4321 };
  assert.equal(h.post({ action: "backup", token, backup }).ok, true);
  assert.deepEqual(h.post({ action: "ping", token }), {
    ok: true,
    hasBackup: true,
    latestRevision: 4321
  });
  assert.equal(h.activeFileCount(), 1);
});

test("the deployed source does not contain a hard-coded backup secret", () => {
  assert.match(source, /const MAR3Y_PROP_TOKEN = "MAR3Y_BACKUP_TOKEN"/);
  assert.doesNotMatch(source, /CHANGE_ME_WITH_A_LONG_RANDOM_SECRET|const MAR3Y_BACKUP_TOKEN\s*=/);
});


test("restore refuses corrupt or malformed latest Drive content without falling back to an older backup", () => {
  const token = "test-secret-32-characters-minimum";
  const cases = [
    ["malformed JSON", "{not-json", /Cannot read latest backup:/],
    ["missing settings", JSON.stringify({ _lastSavedAt: 2000 }), "Stored backup is invalid"],
    ["non-object settings", JSON.stringify({ settings: "bad", _lastSavedAt: 2000 }), "Stored backup is invalid"],
    ["array settings", JSON.stringify({ settings: [], _lastSavedAt: 2000 }), "Stored backup is invalid"]
  ];

  for (const [label, rawContent, expectedError] of cases) {
    const h = createHarness();
    h.setToken(token);
    assert.equal(h.post({ action: "backup", token, backup: { settings: { farmName: "Older valid backup" }, _lastSavedAt: 1000 } }).ok, true);
    assert.equal(h.post({ action: "backup", token, backup: { settings: { farmName: "Latest backup" }, _lastSavedAt: 2000 } }).ok, true);
    const latestId = h.properties.get("MAR3Y_BACKUP_LATEST_FILE_ID");
    h.files.get(latestId).content = rawContent;

    const restored = h.post({ action: "restore", token });
    assert.equal(restored.ok, false, label + " must be rejected");
    if (expectedError instanceof RegExp) assert.match(restored.error, expectedError, label);
    else assert.equal(restored.error, expectedError, label);
    assert.equal(h.properties.get("MAR3Y_BACKUP_LATEST_FILE_ID"), latestId, label + " must not repoint to an older file");
    assert.equal(h.activeFileCount(), 2, label + " must not delete or replace either backup");
  }
});

test("restore refuses missing, string, non-positive and unsafe latest backup revisions", () => {
  const token = "test-secret-32-characters-minimum";
  const invalidRevisions = [
    ["missing", undefined, true],
    ["null", null, false],
    ["zero", 0, false],
    ["negative", -1, false],
    ["numeric string", "2000", false],
    ["unsafe integer", Number.MAX_SAFE_INTEGER + 1, false]
  ];

  for (const [label, revision, omitRevision] of invalidRevisions) {
    const h = createHarness();
    h.setToken(token);
    assert.equal(h.post({ action: "backup", token, backup: { settings: { farmName: "Older valid backup" }, _lastSavedAt: 1000 } }).ok, true);
    assert.equal(h.post({ action: "backup", token, backup: { settings: { farmName: "Latest backup" }, _lastSavedAt: 2000 } }).ok, true);
    const latestId = h.properties.get("MAR3Y_BACKUP_LATEST_FILE_ID");
    const corruptBackup = { settings: { farmName: "Corrupt latest backup" } };
    if (!omitRevision) corruptBackup._lastSavedAt = revision;
    h.files.get(latestId).content = JSON.stringify(corruptBackup);

    const restored = h.post({ action: "restore", token });
    assert.equal(restored.ok, false, label + " revision must be rejected");
    assert.equal(restored.error, "Stored backup revision is invalid", label);
    assert.equal(h.properties.get("MAR3Y_BACKUP_LATEST_FILE_ID"), latestId, label + " must not repoint to an older file");
    assert.equal(h.activeFileCount(), 2, label + " must not delete or replace either backup");
  }
});

test("backup revision guard rejects missing and malformed revisions before any Drive or backup-property mutation", () => {
  const h = createHarness();
  const token = "test-secret-32-characters-minimum";
  h.setToken(token);

  const send = backup => h.post({ action: "backup", token, backup });
  const invalidBeforeAnyBackup = send({ settings: {} });
  assert.equal(invalidBeforeAnyBackup.ok, false);
  assert.equal(invalidBeforeAnyBackup.error, "INVALID_BACKUP_REVISION");
  assert.equal(h.folderCount(), 0, "invalid first request must not create a Drive folder");
  assert.equal(h.activeFileCount(), 0);
  assert.equal(h.properties.has("MAR3Y_BACKUP_LATEST_FILE_ID"), false);
  assert.equal(h.properties.has("MAR3Y_BACKUP_LATEST_CLIENT_REVISION"), false);

  const initial = { settings: { farmName: "QA baseline" }, _lastSavedAt: 5000 };
  assert.equal(send(initial).ok, true);
  const originalFileId = h.properties.get("MAR3Y_BACKUP_LATEST_FILE_ID");
  const originalRevision = h.properties.get("MAR3Y_BACKUP_LATEST_CLIENT_REVISION");
  const originalFileCount = h.activeFileCount();

  const malformed = [
    ["missing", { settings: {} }],
    ["null", { settings: {}, _lastSavedAt: null }],
    ["zero", { settings: {}, _lastSavedAt: 0 }],
    ["negative", { settings: {}, _lastSavedAt: -1 }],
    ["string garbage", { settings: {}, _lastSavedAt: "not-a-number" }],
    ["numeric string", { settings: {}, _lastSavedAt: "6000" }],
    ["NaN", { settings: {}, _lastSavedAt: NaN }],
    ["Infinity", { settings: {}, _lastSavedAt: Infinity }],
    ["unsafe integer", { settings: {}, _lastSavedAt: Number.MAX_SAFE_INTEGER + 1 }]
  ];

  for (const [label, backup] of malformed) {
    const result = send(backup);
    assert.equal(result.ok, false, label + " revision must be rejected");
    assert.equal(result.error, "INVALID_BACKUP_REVISION", label + " should use the stable validation error");
    assert.equal(h.activeFileCount(), originalFileCount, label + " must not create a Drive file");
    assert.equal(h.properties.get("MAR3Y_BACKUP_LATEST_FILE_ID"), originalFileId, label + " must not replace latest file");
    assert.equal(h.properties.get("MAR3Y_BACKUP_LATEST_CLIENT_REVISION"), originalRevision, label + " must not change revision");
    assert.equal(h.post({ action: "restore", token }).backup.settings.farmName, "QA baseline",
      label + " must leave restore pointed at the previous backup");
  }
});

test("backup revision guard rejects corrupt stored revision state without Drive mutation", () => {
  const h = createHarness();
  const token = "test-secret-32-characters-minimum";
  h.setToken(token);
  h.properties.set("MAR3Y_BACKUP_LATEST_CLIENT_REVISION", "not-a-revision");
  const result = h.post({
    action: "backup",
    token,
    backup: { settings: {}, _lastSavedAt: 6000 }
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "INVALID_STORED_BACKUP_REVISION");
  assert.equal(h.folderCount(), 0);
  assert.equal(h.activeFileCount(), 0);
});

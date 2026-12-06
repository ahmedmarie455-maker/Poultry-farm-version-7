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
  let driveAvailable = true;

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
    isTrashed() { return this.trashed; }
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
    getRootFolder() {
      if (!driveAvailable) throw new Error("Drive access denied");
      return { getId: () => "root-drive" };
    },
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
    setToken(value) { scriptProperties.setProperty("MAR3Y_BACKUP_TOKEN", value); },
    setDriveAvailable(value) { driveAvailable = Boolean(value); }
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
  const staleRequests = [
    { settings: {}, _lastSavedAt: 2999 },
    { settings: {} },
    { settings: {}, _lastSavedAt: 0 }
  ];
  for (const backup of staleRequests) {
    const stale = h.post({ action: "backup", token, backup });
    assert.equal(stale.ok, false);
    assert.equal(stale.conflict, true);
    assert.equal(stale.error, "STALE_BACKUP");
    assert.equal(stale.latestRevision, 3000);
  }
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
    driveAccess: true,
    hasBackup: false,
    latestRevision: 0
  });
  const backup = { settings: { farmName: "QA" }, _lastSavedAt: 4321 };
  assert.equal(h.post({ action: "backup", token, backup }).ok, true);
  assert.deepEqual(h.post({ action: "ping", token }), {
    ok: true,
    driveAccess: true,
    hasBackup: true,
    latestRevision: 4321
  });
  assert.equal(h.activeFileCount(), 1);

  h.setDriveAvailable(false);
  const unavailable = h.post({ action: "ping", token });
  assert.equal(unavailable.ok, false);
  assert.match(unavailable.error, /Drive access denied/);
});

test("the deployed source does not contain a hard-coded backup secret", () => {
  assert.match(source, /const MAR3Y_PROP_TOKEN = "MAR3Y_BACKUP_TOKEN"/);
  assert.match(source, /DriveApp\\.getRootFolder\\(\\)/);
  assert.match(source, /latestFile\\.isTrashed\\(\\)/);
  assert.doesNotMatch(source, /CHANGE_ME_WITH_A_LONG_RANDOM_SECRET|const MAR3Y_BACKUP_TOKEN\s*=/);
});

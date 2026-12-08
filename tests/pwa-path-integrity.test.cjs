"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const mirrors = [
  ["index.html", "staging/index.html"],
  ["manifest.webmanifest", "staging/manifest.webmanifest"],
  ["js/supabase-data-layer.js", "staging/js/supabase-data-layer.js"],
  ["js/supabase-transaction-layer.js", "staging/js/supabase-transaction-layer.js"],
  ["js/cloud-migration-planner.js", "staging/js/cloud-migration-planner.js"],
  ["js/partner-allocation-engine.js", "staging/js/partner-allocation-engine.js"],
  ["icons/apple-touch-icon.png", "staging/icons/apple-touch-icon.png"],
  ["icons/favicon-32.png", "staging/icons/favicon-32.png"],
  ["icons/icon-192.png", "staging/icons/icon-192.png"],
  ["icons/icon-512.png", "staging/icons/icon-512.png"],
  ["icons/mar3y-logo.svg", "staging/icons/mar3y-logo.svg"]
];

test("isolated Staging PWA mirrors the current root app and runtime assets", () => {
  for (const [rootPath, stagingPath] of mirrors) {
    assert.deepEqual(
      fs.readFileSync(stagingPath),
      fs.readFileSync(rootPath),
      `Staging PWA asset is out of sync: ${stagingPath}`
    );
  }
  const html = fs.readFileSync("staging/index.html", "utf8");
  assert.ok(html.includes("navigator.serviceWorker.register('./sw.js', { scope: './' })"));
});

test("Staging PWA manifest and service worker remain isolated from Production cache", () => {
  const manifest = JSON.parse(fs.readFileSync("staging/manifest.webmanifest", "utf8"));
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");

  const worker = fs.readFileSync("staging/sw.js", "utf8");
  assert.match(worker, /CACHE_VERSION\\s*=\\s*['"]mar3y-staging-erp-v2['"]/);
  assert.match(worker, /key\\.startsWith\\(['"]mar3y-staging-erp-['"]\\)/);
  assert.doesNotMatch(worker, /mar3y-erp-v25/);

  for (const [, stagingPath] of mirrors.slice(2)) {
    assert.ok(fs.existsSync(stagingPath), `Missing cached Staging asset: ${stagingPath}`);
  }
});

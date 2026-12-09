"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const mirrors = [
  ["manifest.webmanifest", "staging/manifest.webmanifest"],
  ["js/supabase-data-layer.js", "staging/js/supabase-data-layer.js"],
  ["js/supabase-transaction-layer.js", "staging/js/supabase-transaction-layer.js"],
  ["js/cloud-migration-planner.js", "staging/js/cloud-migration-planner.js"],
  ["js/partner-allocation-engine.js", "staging/js/partner-allocation-engine.js"],
  ["icons/apple-touch-icon.png", "staging/icons/apple-touch-icon.png"],
  ["icons/favicon-32.png", "staging/icons/favicon-32.png"],
  ["icons/icon-192.png", "staging/icons/icon-192.png"],
  ["icons/icon-512.png", "staging/icons/icon-512.png"],
  ["icons/mar3y-logo.svg", "staging/icons/mar3y-logo.svg"],
  ["icons/mar3y-pwa.svg", "staging/icons/mar3y-pwa.svg"]
];

function pngDimensions(path) {
  const bytes = fs.readFileSync(path);
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", path + " must be a valid PNG");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

test("Personal Farm root and cloud Staging intentionally use separate app shells", () => {
  const rootHtml = fs.readFileSync("index.html", "utf8");
  const stagingHtml = fs.readFileSync("staging/index.html", "utf8");
  assert.match(rootHtml, /const MAR3Y_BACKEND = "local"/);
  assert.ok(!rootHtml.includes("cdn.jsdelivr.net/npm/@supabase/supabase-js"));
  assert.match(stagingHtml, /get\("backend"\) === "staging"/);
  assert.ok(stagingHtml.includes("cdn.jsdelivr.net/npm/@supabase/supabase-js"));
  assert.ok(rootHtml.includes("navigator.serviceWorker.register('./sw.js', { scope: './' })"));
  assert.ok(stagingHtml.includes("navigator.serviceWorker.register('./sw.js', { scope: './' })"));
  const rootWorker = fs.readFileSync("sw.js", "utf8");
  assert.ok(rootWorker.includes("key.startsWith('mar3y-erp-')"));
  assert.ok(!rootWorker.includes("keys.filter(key => key !== CACHE_VERSION"));
  for (const [rootPath, stagingPath] of mirrors) {
    assert.deepEqual(
      fs.readFileSync(stagingPath),
      fs.readFileSync(rootPath),
      `Shared PWA asset is out of sync: ${stagingPath}`
    );
  }
});

test("PWA launcher and browser icons use the approved Ahmed Marei signature artwork", () => {
  const manifest = JSON.parse(fs.readFileSync("manifest.webmanifest", "utf8"));
  assert.deepEqual(manifest.icons, [
    { src: "./icons/apple-touch-icon.png", sizes: "180x180", type: "image/png", purpose: "any" },
    { src: "./icons/mar3y-pwa.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }
  ]);
  const launcherSvg = fs.readFileSync("icons/mar3y-pwa.svg", "utf8");
  assert.ok(launcherSvg.includes("data:image/png;base64,"));
  assert.match(launcherSvg, /viewBox="0 0 180 180"/);
  const svg = fs.readFileSync("icons/mar3y-logo.svg", "utf8");
  assert.match(svg, /href="\.\/apple-touch-icon\.png"/);
  const apple = fs.readFileSync("icons/apple-touch-icon.png");
  assert.equal(apple.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.deepEqual([apple.readUInt32BE(16), apple.readUInt32BE(20)], [180, 180]);
  const html = fs.readFileSync("index.html", "utf8");
  assert.ok(html.includes('./icons/mar3y-logo.svg'));
  assert.ok(html.includes('./icons/apple-touch-icon.png'));
  assert.ok(html.includes('<img src="./icons/apple-touch-icon.png" alt="Mar3y Poultry Farm logo"'));
  const worker = fs.readFileSync("sw.js", "utf8");
  assert.match(worker, /CACHE_VERSION\s*=\s*['"]mar3y-erp-v33['"]/);
  assert.ok(worker.includes("./icons/mar3y-logo.svg"));
  assert.ok(worker.includes("./icons/apple-touch-icon.png"));
  assert.ok(worker.includes("./icons/mar3y-pwa.svg"));
  assert.ok(!worker.includes("./icons/icon-192.png"));
  assert.ok(!worker.includes("./icons/icon-512.png"));
  assert.ok(worker.includes("./icons/favicon-32.png"));
});

test("Staging PWA manifest and service worker remain isolated from Production cache", () => {
  const manifest = JSON.parse(fs.readFileSync("staging/manifest.webmanifest", "utf8"));
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");

  const worker = fs.readFileSync("staging/sw.js", "utf8");
  assert.match(worker, /CACHE_VERSION\s*=\s*['"]mar3y-staging-erp-v6['"]/);
  assert.match(worker, /key\.startsWith\(['"]mar3y-staging-erp-['"]\)/);
  assert.doesNotMatch(worker, /mar3y-erp-v25/);

  for (const [, stagingPath] of mirrors.slice(2)) {
    assert.ok(fs.existsSync(stagingPath), `Missing cached Staging asset: ${stagingPath}`);
  }
});

test("local owner username pattern is valid in modern Unicode regex mode and matches AuthService rules", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const match = html.match(/id="local-owner-username"[^>]*pattern="([^"]+)"/);
  assert.ok(match, "local owner username field must define a browser validation pattern");
  assert.equal(match[1], "[A-Za-z0-9._\\x2d]{3,32}");
  const validator = new RegExp("^(?:" + match[1] + ")$", "v");
  for (const value of ["abc", "admin", "farm-owner", "a_b", "a.b", "-abc"]) {
    assert.equal(validator.test(value), true, "valid username rejected: " + value);
  }
  for (const value of ["ab", "bad name", "name@", "a".repeat(33)]) {
    assert.equal(validator.test(value), false, "invalid username accepted: " + value);
  }
});

test("fresh Personal Farm install requires owner-created credentials and strong PBKDF2", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const start = html.indexOf("function createDefaultDB()");
  const end = html.indexOf("function normalizeDB", start);
  assert.ok(start >= 0 && end > start, "Could not locate default database factory");
  const defaults = html.slice(start, end);
  assert.match(defaults, /managerPin:\s*""/);
  assert.match(defaults, /users:\s*\[\]/);
  assert.doesNotMatch(defaults, /password:\s*["']1234["']/);
  assert.doesNotMatch(defaults, /managerPin:\s*["']1234["']/);
  assert.match(defaults, /ownerSetupCompleted:\s*false/);
  assert.match(html, /async createLocalOwner\(displayName, username, password\)/);
  assert.match(html, /needsOwnerSetup = MAR3Y_BACKEND === "local"/);
  assert.match(html, /PBKDF2_ITERATIONS:\s*600000/);
  assert.match(html, /passwordIterations:\s*hash\.iterations/);
  assert.match(html, /passwordIterations/);
  assert.match(html, /ownerSetupCompleted = db\.users\.length > 0/);
  assert.doesNotMatch(html, /if \(!db\.users\.length\) db\.users = Utils\.clone\(def\.users\)/);
});

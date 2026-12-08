const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");

test("Personal Farm Edition does not auto-upload or auto-retry after a manual backup attempt", () => {
  const cloudStart = html.indexOf("const CloudSync = {");
  const cloudEnd = html.indexOf("\n};\nwindow.addEventListener(\"online\"", cloudStart);
  assert.ok(cloudStart >= 0 && cloudEnd > cloudStart, "CloudSync service must exist");

  const cloud = html.slice(cloudStart, cloudEnd);
  const pushStart = cloud.indexOf("async push(silent = false)");
  const pushEnd = cloud.indexOf("async applyRemote(", pushStart);
  assert.ok(pushStart >= 0 && pushEnd > pushStart, "manual push workflow must exist");

  const push = cloud.slice(pushStart, pushEnd);
  const finallyStart = push.lastIndexOf("finally {");
  assert.ok(finallyStart >= 0, "push cleanup/finally block must exist");
  const cleanup = push.slice(finallyStart);

  assert.match(
    cleanup,
    /if \(MAR3Y_BACKEND !== "local" && \(rerun \|\| \(succeeded && Number\(DB\._lastSavedAt \|\| 0\) > sentRevision\)\)\)\s*\{\s*this\.scheduleAutoPush\(\);/
  );
  assert.match(
    cleanup,
    /else if \(MAR3Y_BACKEND !== "local" && !succeeded && this\.hasPending\(\)/
  );
});

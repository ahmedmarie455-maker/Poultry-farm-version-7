const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");

test("password recovery keeps the selected backend in its redirect URL", () => {
  assert.match(html, /const redirectTo = window\.location\.origin \+ window\.location\.pathname \+ window\.location\.search/);
});

test("password recovery explains Supabase email rate limits and avoids duplicate clicks", () => {
  assert.match(html, /email rate limit exceeded/i);
  assert.match(html, /resetButton\.disabled = true/);
  assert.match(html, /انتظر حتى تنتهي مهلة الحماية/);
});


test("expired Supabase recovery links show a clear message and preserve backend selection", () => {
  assert.match(html, /new URLSearchParams\(String\(window\.location\.hash/);
  assert.match(html, /otp_expired:/);
  assert.match(html, /window\.location\.pathname \+ window\.location\.search/);
  assert.match(html, /انتهت صلاحيته\. اطلب رابطًا جديدًا/);
});

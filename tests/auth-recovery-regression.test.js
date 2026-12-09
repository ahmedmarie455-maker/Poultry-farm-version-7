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


test("Supabase detects recovery links and opens the reset flow only for PASSWORD_RECOVERY", () => {
  assert.match(html, /detectSessionInUrl:\s*true/);
  assert.match(html, /supabaseClient\.auth\.onAuthStateChange\(\(event\)\s*=>\s*\{\s*if \(event === "PASSWORD_RECOVERY"\)\s*\{\s*setTimeout\(\(\) => this\.openPasswordRecoveryModal\(\), 0\);/);
});

test("password reset validates confirmation and clears the recovery session only after a successful update", () => {
  assert.match(html, /if \(password\.length < 6\)[\s\S]*?if \(password !== confirmation\)/);
  assert.match(html, /await AuthService\.updatePassword\(password\);\s*await AuthService\.clearSession\(\);/);
  assert.match(html, /catch \(error\) \{\s*button\.disabled = false;/);
});

test("forgot-password responses do not disclose whether an email is registered", () => {
  assert.match(html, /لو البريد مسجل، هيوصلك رابط آمن لإعادة تعيين كلمة المرور/);
});

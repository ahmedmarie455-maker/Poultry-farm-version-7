const { test, expect } = require("@playwright/test");

test("Personal Farm Edition signs in and keeps local farm data usable offline", async ({ page, context }) => {
  const pageErrors = [];
  const supabaseRequests = [];
  const supabaseSdkRequests = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("request", request => {
    try {
      const url = new URL(request.url());
      if (url.hostname.endsWith(".supabase.co")) supabaseRequests.push(url.href);
      if (url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("/supabase-js")) supabaseSdkRequests.push(url.href);
    } catch (_) {}
  });

  // The personal edition must not load or depend on the remote Supabase SDK or Auth service.
  await page.route("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2", route => route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });

  await expect(page.locator("#login-screen")).toBeVisible();
  await expect(page.locator("#environment-banner")).toBeHidden();
  await expect(page.locator("#login-user")).toHaveAttribute("type", "text");
  await expect(page.locator("#btn-forgot-password")).toBeHidden();
  expect(await page.evaluate(() => MAR3Y_BACKEND)).toBe("local");
  expect(await page.evaluate(() => supabaseClient === null)).toBe(true);

  await page.locator("#login-user").fill("admin");
  await page.locator("#login-pass").fill("1234");
  await page.locator("#btn-login-submit").click();
  await expect(page.locator("#v5-new-password")).toBeVisible();
  await page.locator("#v5-new-password").fill("Mar3yFarm#2026");
  await page.locator("#v5-confirm-password").fill("Mar3yFarm#2026");
  await page.locator("#v5-save-security").click();

  await expect(page.locator("#app-shell")).toBeVisible();
  await expect(page.locator("#modal-overlay")).toBeHidden();
  const localState = await page.evaluate(() => ({
    user: AuthService.currentUser?.username,
    passwordHashPresent: Boolean(DB.users.find(user => user.username === "admin")?.passwordHash),
    plaintextPasswordCleared: DB.users.find(user => user.username === "admin")?.password === "",
    mustChangePassword: DB.users.find(user => user.username === "admin")?.mustChangePassword,
    sessionId: localStorage.getItem(SESSION_KEY),
    supabaseClientIsNull: supabaseClient === null
  }));
  expect(localState.user).toBe("admin");
  expect(localState.passwordHashPresent).toBe(true);
  expect(localState.plaintextPasswordCleared).toBe(true);
  expect(localState.mustChangePassword).toBe(false);
  expect(localState.sessionId).toBeTruthy();
  expect(localState.supabaseClientIsNull).toBe(true);

  await page.evaluate(() => {
    DB.settings.farmName = "Local Farm Persistence QA";
    if (!StorageEngine.save(DB, { skipCloud: true })) throw new Error("Local save failed");
  });
  await page.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return Boolean(registration && registration.active);
  }, null, { timeout: 20000 });

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#app-shell")).toBeVisible();
  expect(await page.evaluate(() => DB.settings.farmName)).toBe("Local Farm Persistence QA");
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#app-shell")).toBeVisible({ timeout: 15000 });
  expect(await page.evaluate(() => ({
    backend: MAR3Y_BACKEND,
    farmName: DB.settings.farmName,
    user: AuthService.currentUser?.username,
    hasSession: Boolean(localStorage.getItem(SESSION_KEY))
  }))).toEqual({
    backend: "local",
    farmName: "Local Farm Persistence QA",
    user: "admin",
    hasSession: true
  });
  expect(supabaseRequests).toEqual([]);
  expect(supabaseSdkRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});

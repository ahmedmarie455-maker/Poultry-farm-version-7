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
  await expect(page.locator("#local-owner-setup")).toBeVisible();
  await expect(page.locator("#login-form")).toBeHidden();
  await expect(page.locator("#btn-forgot-password")).toBeHidden();
  expect(await page.evaluate(() => MAR3Y_BACKEND)).toBe("local");
  expect(await page.evaluate(() => supabaseClient === null)).toBe(true);
  expect(await page.evaluate(() => DB.users.length)).toBe(0);

  await page.locator("#local-owner-name").fill("Personal Farm Owner");
  await page.locator("#local-owner-username").fill("admin");
  await page.locator("#local-owner-password").fill("Mar3yFarm#2026");
  await page.locator("#local-owner-confirm").fill("Mar3yFarm#2026");
  await page.locator("#btn-create-local-owner").click();
  await expect(page.locator("#app-shell")).toBeVisible();
  await expect(page.locator("#modal-overlay")).toBeHidden();
  const localState = await page.evaluate(() => ({
    user: AuthService.currentUser?.username,
    passwordHashPresent: Boolean(DB.users.find(user => user.username === "admin")?.passwordHash),
    plaintextPasswordCleared: DB.users.find(user => user.username === "admin")?.password === "",
    passwordIterations: DB.users.find(user => user.username === "admin")?.passwordIterations,
    mustChangePassword: DB.users.find(user => user.username === "admin")?.mustChangePassword,
    ownerSetupCompleted: DB.settings.ownerSetupCompleted,
    managerPinMustChange: DB.settings.managerPinMustChange,
    sessionId: localStorage.getItem(SESSION_KEY),
    supabaseClientIsNull: supabaseClient === null,
    usersCount: DB.users.length
  }));
  expect(localState.user).toBe("admin");
  expect(localState.passwordHashPresent).toBe(true);
  expect(localState.plaintextPasswordCleared).toBe(true);
  expect(localState.passwordIterations).toBe(600000);
  expect(localState.mustChangePassword).toBe(false);
  expect(localState.ownerSetupCompleted).toBe(true);
  expect(localState.managerPinMustChange).toBe(false);
  expect(localState.sessionId).toBeTruthy();
  expect(localState.supabaseClientIsNull).toBe(true);
  expect(localState.usersCount).toBe(1);

  await page.locator("#btn-logout").click();
  await expect(page.locator("#login-screen")).toBeVisible();
  await expect(page.locator("#local-owner-setup")).toBeHidden();
  await expect(page.locator("#login-form")).toBeVisible();
  await page.locator("#login-user").fill("admin");
  await page.locator("#login-pass").fill("Mar3yFarm#2026");
  await page.locator("#btn-login-submit").click();
  await expect(page.locator("#app-shell")).toBeVisible();
  await expect(page.locator("#modal-overlay")).toBeHidden();

  // Verify the actual local shell loads the same deterministic profit-allocation engine
  // covered by the Node regression suite, without invoking the legacy QA dashboard harness.
  const financeQa = await page.evaluate(() => {
    const result = PartnerAllocationEngine.calculateByCapital({
      netProfit: 100000,
      managementRatePct: 25,
      partners: [
        { partnerId: "P1", name: "Partner 1", closingCapitalBalance: 60000 },
        { partnerId: "P2", name: "Partner 2", closingCapitalBalance: 40000 }
      ]
    });
    return {
      managementAllocation: result.managementAllocation,
      residualProfit: result.residualProfit,
      partner1Allocation: result.capitalPercentages.find(row => row.partnerId === "P1")?.allocation,
      partner2Allocation: result.capitalPercentages.find(row => row.partnerId === "P2")?.allocation,
      totalAllocated: result.managementAllocation + result.totalPartnerAllocation
    };
  });
  expect(financeQa).toEqual({
    managementAllocation: 25000,
    residualProfit: 75000,
    partner1Allocation: 45000,
    partner2Allocation: 30000,
    totalAllocated: 100000
  });

  const restoreQa = await page.evaluate(() => {
    const local = Object.assign({}, AuthService.currentUser, {
      id:"LOCAL-OWNER-ID", username:"admin", passwordHash:"local-hash",
      passwordSalt:"local-salt", passwordAlgo:"pbkdf2-sha256", mustChangePassword:false
    });
    const matching = CloudSync.mergeRestoredUsers([
      { id:"REMOTE-OWNER-ID", username:"admin", name:"Backup Owner", role:"مدير البرنامج", active:true }
    ], [local]);
    const differentName = CloudSync.mergeRestoredUsers([
      { id:"REMOTE-OLD-OWNER", username:"oldowner", name:"Old Owner", role:"مدير البرنامج", active:true }
    ], [Object.assign({}, local, { id:"LOCAL-NEW-OWNER", username:"newowner" })]);
    return {
      matchedId: matching[0]?.id,
      matchedHash: matching[0]?.passwordHash,
      matchedActive: matching[0]?.active,
      unmatchedRemoteActive: differentName.find(user => user.username === "oldowner")?.active,
      localOwnerPreserved: differentName.some(user => user.id === "LOCAL-NEW-OWNER" && user.username === "newowner" && user.active)
    };
  });
  expect(restoreQa).toEqual({
    matchedId:"LOCAL-OWNER-ID", matchedHash:"local-hash", matchedActive:true,
    unmatchedRemoteActive:false, localOwnerPreserved:true
  });

  const capacityQa = await page.evaluate(() => {
    const previousUser = AuthService.currentUser;
    if (!previousUser || !AuthService.can("add", "cycles")) {
      throw new Error("The signed-in local owner must have cycle-creation permission for this capacity test.");
    }
    const db = createDefaultDB();
    // Use the authenticated local owner. A fresh empty database has no users,
    // so db.users[0] is undefined and would test an invalid authorization fixture.
    AuthService.currentUser = previousUser;
    try {
      let missingCapacityRejected = false;
      try { TxService.saveCycle({ name:"No capacity", initialCount:100, plannedBirds:150 }, db); }
      catch (error) { missingCapacityRejected = /سعة العنبر/.test(error.message); }
      db.settings.shedCapacityBirds = 1000;
      let overCapacityRejected = false;
      try { TxService.saveCycle({ name:"Over capacity", initialCount:1001, plannedBirds:1500 }, db); }
      catch (error) { overCapacityRejected = /يتجاوز سعة العنبر/.test(error.message); }
      const accepted = TxService.saveCycle({ name:"Capacity accepted", initialCount:1000, plannedBirds:1500 }, db);
      db.settings.shedCapacityBirds = 2500;
      const afterExpansion = TxService.saveCycle({ name:"After expansion", initialCount:2500, plannedBirds:3000 }, db);
      return {
        missingCapacityRejected, overCapacityRejected,
        actualCount: accepted.initialCount, plannedCount: accepted.plannedBirds,
        expandedActualCount: afterExpansion.initialCount, expandedPlannedCount: afterExpansion.plannedBirds
      };
    } finally { AuthService.currentUser = previousUser; }
  });
  expect(capacityQa).toEqual({
    missingCapacityRejected: true, overCapacityRejected: true,
    actualCount: 1000, plannedCount: 1500,
    expandedActualCount: 2500, expandedPlannedCount: 3000
  });

  await page.evaluate(() => {
    DB.settings.shedCapacityBirds = 1800;
    DB.settings.farmName = "Local Farm Persistence QA";
    if (!StorageEngine.save(DB, { skipCloud: true })) throw new Error("Local save failed");
    Views._openCycleModal();
  });
  await expect(page.locator("#f-cyc-planned")).toBeVisible();
  await expect(page.locator("#f-cyc-count")).toBeVisible();
  const cycleForm = await page.evaluate(() => ({
    plannedLabel: document.querySelector('label[for="f-cyc-planned"]')?.textContent || document.getElementById("modal-body")?.textContent.includes("العدد المخطط (للتخطيط فقط)"),
    actualLabel: document.getElementById("modal-body")?.textContent.includes("العدد الفعلي عند التسكين"),
    capacityHint: document.getElementById("modal-body")?.textContent.includes("1,800 طائر")
  }));
  expect(cycleForm).toEqual({ plannedLabel:true, actualLabel:true, capacityHint:true });
  await page.evaluate(() => UI.closeModal());
  await page.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return Boolean(registration && registration.active);
  }, null, { timeout: 20000 });

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#app-shell")).toBeVisible();
  expect(await page.evaluate(() => DB.settings.farmName)).toBe("Local Farm Persistence QA");
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  // Exercise an actual offline navigation without relying on server fallback.
  // The service worker must serve the cached app shell and local storage must
  // restore both the database and the local owner session.
  const offlineNavigation = page.reload({ waitUntil: "domcontentloaded" });
  await offlineNavigation;
  await expect(page.locator("#app-shell")).toBeVisible({ timeout: 20000 });
  await expect.poll(() => page.evaluate(() => ({
    backend: MAR3Y_BACKEND,
    farmName: DB.settings.farmName,
    user: AuthService.currentUser?.username,
    hasSession: Boolean(localStorage.getItem(SESSION_KEY)),
    databaseUserExists: (DB.users || []).some(user => user.id === localStorage.getItem(SESSION_KEY))
  }))).toEqual({
    backend: "local",
    farmName: "Local Farm Persistence QA",
    user: "admin",
    hasSession: true,
    databaseUserExists: true
  });
  expect(supabaseRequests).toEqual([]);
  expect(supabaseSdkRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});

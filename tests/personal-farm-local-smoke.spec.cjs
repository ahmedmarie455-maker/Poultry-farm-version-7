const { test, expect } = require("@playwright/test");

test("Personal Farm Edition signs in and keeps local farm data usable offline", async ({ page, context }) => {
  // This is the longest end-to-end smoke path; allow for cold Chromium startup in CI.
  test.setTimeout(90_000);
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
  const localSaveFailure = await page.evaluate(() => {
    const committed = localStorage.getItem(STORAGE_KEY);
    const originalSetItem = Storage.prototype.setItem;
    let intercepted = false;
    try {
      Storage.prototype.setItem = function(key, value) {
        if (key === STORAGE_KEY) {
          intercepted = true;
          throw new DOMException("Simulated storage quota exhaustion", "QuotaExceededError");
        }
        return originalSetItem.call(this, key, value);
      };
      DB.settings.farmName = "UNSAVED FAILURE TEST";
      const saved = StorageEngine.save(DB, { skipCloud: true });
      return {
        saved,
        intercepted,
        rolledBackInMemory: DB.settings.farmName === "Local Farm Persistence QA",
        persistedValueUnchanged: localStorage.getItem(STORAGE_KEY) === committed,
        errorRecorded: Boolean(StorageEngine.lastSaveError)
      };
    } finally {
      Storage.prototype.setItem = originalSetItem;
    }
  });
  expect(localSaveFailure).toEqual({
    saved: false,
    intercepted: true,
    rolledBackInMemory: true,
    persistedValueUnchanged: true,
    errorRecorded: true
  });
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
  // The service worker serves the document from Cache Storage while offline.
  // Wait for the navigation commit, then assert the fully rendered local shell;
  // waiting for DOMContentLoaded here is flaky on cold CI Chromium + SW navigation.
  await page.reload({ waitUntil: "commit", timeout: 30000 });
  await expect(page.locator("#app-shell")).toBeVisible({ timeout: 30000 });
  // Assert the restored local owner and farm through the rendered shell. This avoids
  // an extra renderer evaluation immediately after an offline navigation.
  await expect(page.locator("#login-screen")).toBeHidden();
  await expect(page.locator("#sb-farm-name")).toContainText("Farm Persistence QA");
  await expect(page.locator("#sb-user-name")).toHaveText("Personal Farm Owner");
  expect(supabaseRequests).toEqual([]);
  expect(supabaseSdkRequests).toEqual([]);
  expect(pageErrors).toEqual([]);


});


test("Personal Farm local backend passes the 53 finance and farm regression scenarios", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#local-owner-setup")).toBeVisible();
  await page.locator("#local-owner-name").fill("Personal Farm QA Owner");
  await page.locator("#local-owner-username").fill("admin");
  await page.locator("#local-owner-password").fill("Mar3yFarm#2026");
  await page.locator("#local-owner-confirm").fill("Mar3yFarm#2026");
  await page.locator("#btn-create-local-owner").click();
  await expect(page.locator("#app-shell")).toBeVisible();
  await expect(page.locator("#modal-overlay")).toBeHidden();

    // Run the same 53 finance/farm regression scenarios used by the Staging smoke test,
    // but against the actual Personal Farm Edition local backend and local owner session.
    const localFinanceQa = await page.evaluate(async () => {
      const all = await QAEngine.runAll();
      return all.filter(x =>
        x.name.includes("التأمين المسترد مساهمة رأسمالية") ||
        x.name.includes("إغلاق الدورة يحفظ لقطة توزيع") ||
        x.name.includes("منع توزيع أرباح دورة قبل مراجعة المصروفات العامة") ||
        x.name.includes("معاينة الإغلاق تعرض التوزيع") ||
        x.name.includes("رفض رد رأس مال يتجاوز الرصيد المتبقي") ||
        x.name.includes("رفض حركات بتاريخ خارج فترة الدورة") ||
        x.name.includes("منع إغلاق دورة بها طيور حية") ||
        x.name.includes("اتزان المركز المالي بعد الإهلاك ومسحوبات الأرباح") ||
        x.name.includes("تقرير الشركاء يستخدم لقطات الإغلاق المعلقة") ||
        x.name.includes("مصروف OPEX المرتبط بالدورة") ||
        x.name.includes("العمالة العامة غير المرتبطة بدورة") ||
        x.name.includes("مصروفات التأسيس والمعدات السابقة لأول دورة") ||
        x.name.includes("التكاليف العامة المستقبلية لا تعطل إغلاق الدورة") ||
        x.name.includes("اليومية دون خصم مخزن تتطلب تكلفة علف يدوية") ||
        x.name.includes("رفض تحصيل فاتورة بيع بأكثر من إجماليها دون أثر نقدي") ||
        x.name.includes("منع حذف أو تقليل فاتورة شراء تسببت في استهلاك مخزونها") ||
        x.name.includes("منع نقل أو تعديل فاتورة بيع من دورة مغلقة") ||
        x.name.includes("رفض سداد فاتورة شراء بأكثر من إجماليها دون أثر نقدي أو مخزني") ||
        x.name.includes("كشف حساب العميل والمورد مرتب زمنياً") ||
        x.name.includes("منع حذف عميل أو مورد مرتبط بحركات مالية") ||
        x.name.includes("تكلفة MWAC تحترم ترتيب الوارد والصرف في نفس اليوم") ||
        x.name.includes("الأصل المستبعد لا يعاد احتساب CAPEX المرتبط به") ||
        x.name.includes("الذمم غير المسندة لطرف تظهر في المركز المالي") ||
        x.name.includes("الدفعات غير المسندة لا تُخصم من ذمم مجهولة الهوية") ||
        x.name.includes("منع تسجيل حركات مالية ومخزنية بتاريخ مستقبلي") ||
        x.name.includes("رفض تحصيل العميل كتمويل مباشر من شريك") ||
        x.name.includes("رفض دفعة لطرف غير موجود") ||
        x.name.includes("رفض مبلغ سداد شراء سالب") ||
        x.name.includes("تعديل فاتورة شراء يستبدل حركة المخزون والسداد") ||
        x.name.includes("حذف فاتورة شراء يعكس المخزون والخزنة") ||
        x.name.includes("تعديل فاتورة بيع يستبدل التحصيل ولا يكرره") ||
        x.name.includes("حذف فاتورة بيع يعكس التحصيل") ||
        x.name.includes("التحصيل البنكي يُسجل في الحساب البنكي المحدد فقط") ||
        x.name.includes("رفض تسجيل حركة بنكية دون حساب صالح") ||
        x.name.includes("رفض تسجيل حركة خزنة بحساب غير موجود") ||
        x.name.includes("V7.18: منع حذف صنف مرتبط بحركات المخزون أو الدورة أو التشغيلات") ||
        x.name.includes("V7.19: منع حذف شريك له مساهمات أو قروض أو قيود تاريخية") ||
        x.name.includes("الحركات اليدوية للخزنة والبنك تتحقق من التاريخ والحساب وتحفظ ذرياً") ||
        x.name.includes("إضافة عميل ومورد تحفظ الأرصدة الافتتاحية الموجبة والسالبة ذرياً") ||
        x.name.includes("التأمين المسترد يعالج مسار الدفع المباشر والخزنة والبنك دون ازدواج") ||
        x.name.includes("التعديل بمعرف غير موجود لا ينشئ سجلاً جديداً ولا يترك أثراً جانبياً") ||
        x.name.includes("دفعات الأطراف تطبّع المبالغ إلى القرش وتطابق دفاتر الطرف والبنك ورأس المال") ||
        x.name.includes("المركز المالي يعرض التأمين المسترد كأصل وقروض الشركاء كالتزام") ||
        x.name.includes("تقرير المخزون يطابق MWAC لكل مخزن وتقرير الربح يوضح طبيعته الإدارية") ||
        x.name.includes("توريد المخزون يصحح الرصيد السالب التاريخي دون تضخيم MWAC") ||
        x.name.includes("الحركات المالية تقرّب للقرش وتعديل سداد قرض الشريك يحسب الرصيد دون ازدواج") ||
        x.name.includes("فواتير الشراء المرتبطة بالدورة تحترم فترة التشغيل وقفل الإغلاق") ||
        x.name.includes("فاتورة شراء متعددة البنود وتعديلها يبدلان المخزون وحركة السداد دون ازدواج") ||
        x.name.includes("فاتورة البيع المرتبطة بدورة ترفض تاريخاً خارج الفترة دون آثار مالية") ||
        x.name.includes("تعديل فاتورة البيع يتحقق من الدورة الجديدة قبل استبدال آثار التحصيل") ||
        x.name.includes("تعديل فاتورة البيع لا يتجاوز قفل الدورة القديمة بتغيير رابط الدورة") ||
        x.name.includes("V7.21: توحيد المتبقي في فواتير البيع والشراء مع كشف الحساب والميزانية") ||
        x.name.includes("V7.17: الدفع المباشر من الشريك يقتصر على المدفوعات الصادرة ولا يسجل تحصيلاً كزيادة رأس مال")
      );
    });
    expect(localFinanceQa).toHaveLength(53);
    expect(localFinanceQa.filter(x => !x.pass)).toEqual([]);

});

test("Personal Farm preserves a corrupt local database for recovery", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#login-screen")).toBeVisible();
  const corruptRaw = "{deliberately-corrupt-local-db";
  await page.evaluate(raw => {
    localStorage.setItem(STORAGE_KEY, raw);
    localStorage.setItem(SESSION_KEY, "STALE-SESSION-MUST-NOT-BE-TRUSTED");
  }, corruptRaw);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(raw =>
    Boolean(StorageEngine.loadError) &&
    localStorage.getItem(STORAGE_KEY) === raw &&
    localStorage.getItem("mar3y_erp_v7_corrupt_backup") === raw
  , corruptRaw);
  await expect(page.locator("#login-screen")).toBeVisible();
  await expect(page.locator("#app-shell")).toBeHidden();
  expect(await page.evaluate(raw => ({
    recoveryMode: Boolean(StorageEngine.loadError),
    originalBytesPreserved: localStorage.getItem(STORAGE_KEY) === raw,
    protectedCopyPreserved: localStorage.getItem("mar3y_erp_v7_corrupt_backup") === raw,
    sessionNotTrusted: localStorage.getItem(SESSION_KEY) === null,
    noDefaultOwnerCreated: (DB.users || []).length === 0
  }), corruptRaw)).toEqual({
    recoveryMode: true,
    originalBytesPreserved: true,
    protectedCopyPreserved: true,
    sessionNotTrusted: true,
    noDefaultOwnerCreated: true
  });
});

test("Personal Farm rejects malformed Drive restore payloads before local snapshot or database replacement", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#local-owner-setup")).toBeVisible();
  await page.locator("#local-owner-name").fill("Backup Guard QA Owner");
  await page.locator("#local-owner-username").fill("backupqa");
  await page.locator("#local-owner-password").fill("Mar3yBackupGuard#2026");
  await page.locator("#local-owner-confirm").fill("Mar3yBackupGuard#2026");
  await page.locator("#btn-create-local-owner").click();
  await expect(page.locator("#app-shell")).toBeVisible();

  const cases = [
    { label:"missing revision", backup:{ settings:{ farmName:"MALFORMED MISSING REVISION" } } },
    { label:"string revision", backup:{ settings:{ farmName:"MALFORMED STRING REVISION" }, _lastSavedAt:"9000" } },
    { label:"null revision", backup:{ settings:{ farmName:"MALFORMED NULL REVISION" }, _lastSavedAt:null } },
    { label:"zero revision", backup:{ settings:{ farmName:"MALFORMED ZERO REVISION" }, _lastSavedAt:0 } },
    { label:"negative revision", backup:{ settings:{ farmName:"MALFORMED NEGATIVE REVISION" }, _lastSavedAt:-1 } },
    { label:"unsafe revision", backup:{ settings:{ farmName:"MALFORMED UNSAFE REVISION" }, _lastSavedAt:Number.MAX_SAFE_INTEGER + 1 } },
    { label:"array settings", backup:{ settings:[], _lastSavedAt:9000 } }
  ];
  const result = await page.evaluate(async scenarios => {
    DB.settings.cloudWebhookUrl = "https://apps-script.invalid/backup";
    DB.settings.cloudBackupToken = "test-backup-token-that-is-not-real";
    DB.settings.farmName = "Local Farm Must Survive Restore Rejection";
    if (!StorageEngine.save(DB, { skipCloud:true })) throw new Error("Could not persist local baseline");
    const baselineDb = JSON.stringify(DB);
    const baselineStorage = localStorage.getItem(STORAGE_KEY);
    const originalFetch = window.fetch;
    const originalSaveSnapshot = StorageEngine.saveSnapshot;
    let snapshotCalls = 0;
    StorageEngine.saveSnapshot = function() {
      snapshotCalls++;
      return originalSaveSnapshot.apply(this, arguments);
    };
    const outcomes = [];
    try {
      for (const scenario of scenarios) {
        window.fetch = async () => ({
          ok:true,
          json:async () => ({ ok:true, backup:scenario.backup })
        });
        const restored = await CloudSync.pull(true);
        outcomes.push({
          label:scenario.label,
          restored,
          localDbUnchanged:JSON.stringify(DB) === baselineDb,
          persistedDbUnchanged:localStorage.getItem(STORAGE_KEY) === baselineStorage
        });
      }
    } finally {
      window.fetch = originalFetch;
      StorageEngine.saveSnapshot = originalSaveSnapshot;
    }
    return {
      outcomes,
      snapshotCalls,
      finalDbUnchanged:JSON.stringify(DB) === baselineDb,
      finalPersistedDbUnchanged:localStorage.getItem(STORAGE_KEY) === baselineStorage
    };
  }, cases);

  expect(result.outcomes).toHaveLength(7);
  expect(result.outcomes.every(item =>
    item.restored === false &&
    item.localDbUnchanged &&
    item.persistedDbUnchanged
  )).toBe(true);
  expect(result.snapshotCalls).toBe(0);
  expect(result.finalDbUnchanged).toBe(true);
  expect(result.finalPersistedDbUnchanged).toBe(true);
});
